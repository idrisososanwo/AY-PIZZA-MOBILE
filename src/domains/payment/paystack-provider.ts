/**
 * Paystack Payment Provider Implementation
 * Follows official Paystack API specifications and converts amounts to kobo.
 */

import { Config, validateEnvironmentConfig } from '../../config/env';
import { supabase } from '../../config/supabase';
import {
  PaymentProvider,
  PaymentInitializationParams,
  PaymentInitializationResult,
  PaymentVerificationResult,
  PaymentVerificationOutcome,
  StagingSimulationParams,
} from './payment-types';

export class PaystackProvider implements PaymentProvider {
  readonly gatewayName = 'paystack';

  /**
   * Initializes a transaction with Paystack.
   * Calculations use integer kobo (Naira * 100).
   */
  async initializePayment(
    params: PaymentInitializationParams
  ): Promise<PaymentInitializationResult> {
    if (params.amount <= 0) {
      throw new Error(`Invalid transaction amount: ₦${params.amount}. Must be greater than zero.`);
    }

    const amountInKobo = Math.round(params.amount * 100);
    const sanitizedOrderNum = params.orderNumber.replace(/[^a-zA-Z0-9]/g, '_');
    const reference = `ay_ord_${sanitizedOrderNum}_${Date.now()}`;

    // Fail-closed client environment and Paystack key prefix enforcement
    const envCheck = validateEnvironmentConfig();
    if (!envCheck.valid) {
      throw new Error(
        `[PaystackProvider] Cannot initialize payment with invalid environment configuration: ${envCheck.errors[0] || 'Invalid configuration.'}`
      );
    }

    const isExplicitDevelopment =
      Config.hasValidAppEnv &&
      Config.isDevelopment &&
      Config.appEnv === 'development' &&
      !Config.isProduction;

    // Attempt backend initialization via Supabase Edge Function
    try {
      const { data, error } = await supabase.functions.invoke('paystack-init', {
        body: {
          orderId: params.orderId,
          receiptToken: params.receiptToken,
        },
      });

      if (!error && data && data.success) {
        return {
          success: true,
          authorizationUrl: data.authorizationUrl,
          accessCode: data.accessCode,
          reference: data.reference,
          amount: params.amount,
          amountInKobo,
        };
      }

      if (!isExplicitDevelopment) {
        return {
          success: false,
          reference,
          amount: params.amount,
          amountInKobo,
          error: error?.message || data?.error || 'Payment initialization failed on server.',
        };
      }
    } catch (err: any) {
      if (!isExplicitDevelopment) {
        return {
          success: false,
          reference,
          amount: params.amount,
          amountInKobo,
          error: err?.message || 'Network error initializing payment.',
        };
      }
    }

    // Synthetic mock checkout is strictly permitted ONLY in explicit 'development' mode
    if (!isExplicitDevelopment) {
      return {
        success: false,
        reference,
        amount: params.amount,
        amountInKobo,
        error: 'Payment initialization failed; offline mock checkout is disabled outside development mode.',
      };
    }

    const sandboxAuthorizationUrl = `https://checkout.paystack.com/sandbox-mock-${reference}`;
    const sandboxAccessCode = `acc_${Math.random().toString(36).substring(2, 10)}`;

    return {
      success: true,
      authorizationUrl: sandboxAuthorizationUrl,
      accessCode: sandboxAccessCode,
      reference,
      amount: params.amount,
      amountInKobo,
    };
  }

  /**
   * Verifies transaction status independently with the backend.
   * Strictly enforces server-authoritative settlement: never returns fake success.
   */
  async verifyPayment(
    reference: string,
    orderId?: string,
    receiptToken?: string
  ): Promise<PaymentVerificationResult> {
    if (!reference || reference.trim().length === 0) {
      throw new Error('Transaction reference is required for verification.');
    }

    const envCheck = validateEnvironmentConfig();
    if (!envCheck.valid) {
      return {
        success: false,
        outcome: 'FAILED',
        paymentReference: reference,
        error: envCheck.errors[0] || 'Payment verification blocked: invalid environment configuration.',
      };
    }

    try {
      const { data, error } = await supabase.functions.invoke('paystack-verify', {
        body: {
          reference: reference.trim(),
          orderId: orderId?.trim(),
          receiptToken: receiptToken?.trim(),
        },
      });

      // 1. Authoritative Server-Side Settlement Confirmation
      if (!error && data && data.success) {
        return {
          success: true,
          outcome: 'SUCCESS',
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          status: data.status || 'CONFIRMED',
          paymentReference: reference,
          channel: data.channel || 'card',
          alreadySettled: data.alreadySettled,
        };
      }

      // 2. Explicit Structured Response from Backend (HTTP 200 with success: false)
      if (data && (data.success === false || data.status)) {
        const rawStatus = (data.status || '').toLowerCase();
        if (rawStatus === 'pending' || rawStatus === 'ongoing' || rawStatus === 'processing') {
          return {
            success: false,
            outcome: 'PENDING',
            paymentReference: reference,
            error: data.message || 'Payment is still processing with your bank or Paystack.',
          };
        }

        if (rawStatus === 'abandoned') {
          return {
            success: false,
            outcome: 'FAILED',
            paymentReference: reference,
            error: data.message || 'Payment was not completed. You can retry with Paystack or choose another option.',
          };
        }

        if (
          rawStatus === 'failed' ||
          rawStatus === 'declined' ||
          rawStatus === 'reversed' ||
          data.success === false
        ) {
          return {
            success: false,
            outcome: 'FAILED',
            paymentReference: reference,
            error: data.message || data.error || 'Payment was cancelled or declined by processor.',
          };
        }
      }

      // 3. Error from Supabase Edge Function Call (Genuine HTTP / Server Errors)
      if (error) {
        let errorMsg = error.message || 'Payment verification failed on server.';
        let outcome: PaymentVerificationOutcome = 'UNKNOWN';

        // Defensive extraction if FunctionsHttpError contains a readable Response context
        if (error.context && typeof error.context.json === 'function') {
          try {
            const errBody = await error.context.json();
            if (errBody && errBody.status) {
              const rawStatus = String(errBody.status).toLowerCase();
              if (rawStatus === 'pending' || rawStatus === 'ongoing' || rawStatus === 'processing') {
                return {
                  success: false,
                  outcome: 'PENDING',
                  paymentReference: reference,
                  error: errBody.message || 'Payment is still processing with your bank or Paystack.',
                };
              }
              if (rawStatus === 'abandoned' || rawStatus === 'failed') {
                return {
                  success: false,
                  outcome: 'FAILED',
                  paymentReference: reference,
                  error: errBody.message || 'Payment was not completed. You can retry with Paystack.',
                };
              }
            }
            if (errBody && errBody.error) {
              errorMsg = errBody.error;
            }
          } catch {
            // Context stream not readable or not JSON; keep standard errorMsg
          }
        }

        const lower = errorMsg.toLowerCase();
        if (lower.includes('pending') || lower.includes('ongoing') || lower.includes('processing')) {
          outcome = 'PENDING';
        } else if (
          lower.includes('declined') ||
          lower.includes('transaction failed') ||
          lower.includes('payment failed') ||
          lower.includes('not found') ||
          lower.includes('cancelled') ||
          lower.includes('rejected') ||
          lower.includes('abandoned')
        ) {
          outcome = 'FAILED';
        }

        return {
          success: false,
          outcome,
          paymentReference: reference,
          error: errorMsg,
        };
      }
    } catch (err: any) {
      return {
        success: false,
        outcome: 'UNKNOWN',
        paymentReference: reference,
        error: err.message || 'Network error verifying payment.',
      };
    }

    // 4. Default Inconclusive Outcome
    return {
      success: false,
      outcome: 'UNKNOWN',
      paymentReference: reference,
      error: 'Payment verification was inconclusive. Your order remains safely preserved.',
    };
  }

  /**
   * Secure Staging-Only Payment Simulation (QA / Internal Testing)
   * Strictly disallowed in production mode.
   * Calls the server-side paystack-simulate Edge Function to execute settle_order_payment.
   */
  async simulateStagingPayment(
    params: StagingSimulationParams
  ): Promise<PaymentVerificationResult> {
    if (Config.isProduction) {
      throw new Error('Payment simulation is strictly forbidden in production mode.');
    }
    if (!Config.hasValidAppEnv || (Config.appEnv !== 'staging' && Config.appEnv !== 'development')) {
      throw new Error('Payment simulation requires an explicit staging or development environment.');
    }

    if (!params.orderId) {
      throw new Error('Order ID is required for simulation.');
    }

    try {
      const { data, error } = await supabase.functions.invoke('paystack-simulate', {
        body: {
          orderId: params.orderId.trim(),
          receiptToken: params.receiptToken?.trim(),
        },
      });

      if (!error && data && data.success) {
        return {
          success: true,
          outcome: 'SUCCESS',
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          status: data.status || 'CONFIRMED',
          paymentReference: data.paymentReference,
          channel: 'qa_simulator',
          simulated: true,
        };
      }

      return {
        success: false,
        outcome: 'FAILED',
        paymentReference: '',
        error: error?.message || data?.error || 'Staging payment simulation was rejected by server.',
      };
    } catch (err: any) {
      return {
        success: false,
        outcome: 'UNKNOWN',
        paymentReference: '',
        error: err.message || 'Network error executing staging simulation.',
      };
    }
  }
}

export const paystackProvider = new PaystackProvider();

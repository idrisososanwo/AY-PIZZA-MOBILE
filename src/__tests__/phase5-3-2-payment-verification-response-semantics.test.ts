/**
 * AY PIZZA — PHASE 5.3.2 TEST SUITE
 * Payment Verification Response Semantics & Error Recovery
 *
 * Covers:
 * 1. Successful verification (HTTP 200, success: true, CONFIRMED)
 * 2. Pending transaction (HTTP 200, success: false, status: pending)
 * 3. Abandoned transaction (HTTP 200, success: false, status: abandoned)
 * 4. Failed transaction (HTTP 200, success: false, status: failed/declined)
 * 5. Genuine Edge Function HTTP failure (HTTP 500 / 403 / non-2xx)
 * 6. Network failure (unhandled fetch / socket exception)
 * 7. Malformed verification response (unexpected payload structure)
 * 8. Zero receipt navigation for unsuccessful transactions
 * 9. Safe retry without duplicate order creation
 * 10. Edge Function and CheckoutModal source contracts
 */

import { paymentService } from '../domains/payment/payment-service';
import { FunctionsClient } from '@supabase/functions-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cartStore } from '../domains/cart/cart-store';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
declare const __dirname: string;

describe('Phase 5.3.2 — Payment Verification Response Semantics', () => {
  const edgeFunctionPath = path.resolve(__dirname, '../../supabase/functions/paystack-verify/index.ts');
  const edgeFunctionSource = fs.readFileSync(edgeFunctionPath, 'utf-8');
  const checkoutModalPath = path.resolve(__dirname, '../components/CheckoutModal.tsx');
  const checkoutModalSource = fs.readFileSync(checkoutModalPath, 'utf-8');
  const providerPath = path.resolve(__dirname, '../domains/payment/paystack-provider.ts');
  const providerSource = fs.readFileSync(providerPath, 'utf-8');

  const mockOrderId = '65b4c2e1-4567-4890-a123-bcde45678901';
  const mockOrderNumber = 'AYP-20261126-501';
  const mockReference = 'ay_ord_AYP_20261126_501_1732662000000';
  const mockReceiptToken = 'rcpt_tok_guest_abc123xyz';

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await cartStore.clearCart();
  });

  // =========================================================================
  // 1. SUCCESSFUL VERIFICATION
  // =========================================================================
  describe('1. Successful Verification', () => {
    it('returns SUCCESS outcome and CONFIRMED status when server confirms settlement', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: {
          success: true,
          orderId: mockOrderId,
          orderNumber: mockOrderNumber,
          status: 'CONFIRMED',
          paymentReference: mockReference,
          alreadySettled: false,
        },
        error: null,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(true);
      expect(result.outcome).toBe('SUCCESS');
      expect(result.status).toBe('CONFIRMED');
      expect(result.orderId).toBe(mockOrderId);
    });
  });

  // =========================================================================
  // 2. PENDING TRANSACTION
  // =========================================================================
  describe('2. Pending Transaction Handling', () => {
    it('maps HTTP 200 pending status into PENDING outcome with friendly message', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: {
          success: false,
          status: 'pending',
          message: 'Payment is awaiting 3DS authorization or bank settlement.',
        },
        error: null,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('PENDING');
      expect(result.error).toContain('Payment is awaiting 3DS authorization');
    });

    it('maps processing or ongoing status into PENDING outcome', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: {
          success: false,
          status: 'ongoing',
          message: 'Bank transfer is being confirmed.',
        },
        error: null,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('PENDING');
    });
  });

  // =========================================================================
  // 3. ABANDONED TRANSACTION
  // =========================================================================
  describe('3. Abandoned Transaction Handling', () => {
    it('maps HTTP 200 abandoned status into FAILED outcome with helpful retry guidance', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: {
          success: false,
          status: 'abandoned',
          message: 'The customer did not complete the transaction.',
        },
        error: null,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('FAILED');
      expect(result.error).toContain('The customer did not complete the transaction');
    });
  });

  // =========================================================================
  // 4. FAILED TRANSACTION
  // =========================================================================
  describe('4. Failed Transaction Handling', () => {
    it('maps HTTP 200 failed / declined status into FAILED outcome', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: {
          success: false,
          status: 'failed',
          message: 'Card declined due to insufficient funds.',
        },
        error: null,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('FAILED');
      expect(result.error).toContain('insufficient funds');
    });
  });

  // =========================================================================
  // 5. GENUINE EDGE FUNCTION HTTP FAILURE
  // =========================================================================
  describe('5. Genuine Edge Function HTTP Failures', () => {
    it('preserves genuine HTTP errors as verification failures without false success', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: null,
        error: {
          name: 'FunctionsHttpError',
          message: 'Edge Function returned a non-2xx status code',
          context: {
            json: async () => ({ error: 'Unauthorized: You do not have permission to verify or settle this order.' }),
          },
        } as any,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(['FAILED', 'UNKNOWN']).toContain(result.outcome);
      expect(result.error).toBeDefined();
    });

    it('defensively parses status from FunctionsHttpError context when available', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: null,
        error: {
          name: 'FunctionsHttpError',
          message: 'Edge Function returned a non-2xx status code',
          context: {
            json: async () => ({
              status: 'abandoned',
              message: 'Customer closed Paystack checkout without completing payment.',
            }),
          },
        } as any,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('FAILED');
      expect(result.error).toContain('Customer closed Paystack checkout');
    });
  });

  // =========================================================================
  // 6. NETWORK FAILURE
  // =========================================================================
  describe('6. Network Failure Handling', () => {
    it('catches network exceptions and returns safe UNKNOWN outcome with error message', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockRejectedValueOnce(
        new Error('Network request failed')
      );

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('UNKNOWN');
      expect(result.error).toContain('Network request failed');
    });
  });

  // =========================================================================
  // 7. MALFORMED VERIFICATION RESPONSE
  // =========================================================================
  describe('7. Malformed Verification Response', () => {
    it('falls back to safe inconclusive outcome when payload has unexpected structure', async () => {
      jest.spyOn(FunctionsClient.prototype, 'invoke').mockResolvedValueOnce({
        data: { randomField: 12345 } as any,
        error: null,
      });

      const result = await paymentService.verifyPayment(mockReference, mockOrderId, mockReceiptToken);
      expect(result.success).toBe(false);
      expect(result.outcome).toBe('UNKNOWN');
      expect(result.error).toContain('inconclusive');
    });
  });

  // =========================================================================
  // 8. ZERO RECEIPT NAVIGATION FOR UNSUCCESSFUL TRANSACTIONS
  // =========================================================================
  describe('8. Zero Receipt Navigation for Unsuccessful Transactions', () => {
    it('ensures CheckoutModal only triggers onPaymentSuccess when verifyResult.success is strictly true', () => {
      expect(checkoutModalSource).toContain('if (verifyResult.success) {');
      expect(checkoutModalSource).toContain('paymentSucceededRef.current = true;');
    });

    it('ensures paystackProvider only returns success: true when settlement is authoritatively confirmed', () => {
      expect(providerSource).toContain('if (!error && data && data.success)');
      expect(providerSource).toContain("outcome: 'SUCCESS'");
    });
  });

  // =========================================================================
  // 9. SAFE RETRY WITHOUT DUPLICATE ORDER CREATION
  // =========================================================================
  describe('9. Safe Retry & Duplicate Order Prevention', () => {
    it('ensures CheckoutModal reuses createdOrderParams on retry instead of creating duplicate orders', () => {
      expect(checkoutModalSource).toContain('if (createdOrderParams && createdOrderParams.orderId)');
      expect(checkoutModalSource).toContain('setCheckoutStep(3)');
    });

    it('ensures CheckoutModal prevents duplicate payment initializations', () => {
      expect(checkoutModalSource).toContain('if (isInitializingPayment) return;');
      expect(checkoutModalSource).toContain('setIsInitializingPayment(true)');
    });
  });

  // =========================================================================
  // 10. EDGE FUNCTION & UI SOURCE CONTRACTS
  // =========================================================================
  describe('10. Edge Function & UI Source Contracts', () => {
    it('verifies paystack-verify returns HTTP 200 for unsuccessful Paystack transactions', () => {
      expect(edgeFunctionSource).toContain("if (transactionData.status !== 'success')");
      // Must return status 200 with structured status
      expect(edgeFunctionSource).toMatch(/status:\s*200,\s*headers:\s*\{\s*\.\.\.corsHeaders/);
      expect(edgeFunctionSource).toContain('status: transactionData.status');
    });

    it('verifies paystack-verify preserves HTTP 400/403/404/500 for genuine server errors', () => {
      expect(edgeFunctionSource).toContain("'Supabase configuration missing.'");
      expect(edgeFunctionSource).toContain('status: 500');
      expect(edgeFunctionSource).toContain("'Order ID is required for verification.'");
      expect(edgeFunctionSource).toContain('status: 400');
      expect(edgeFunctionSource).toContain("'Order not found.'");
      expect(edgeFunctionSource).toContain('status: 404');
      expect(edgeFunctionSource).toContain("'Unauthorized: You do not have permission to verify or settle this order.'");
      expect(edgeFunctionSource).toContain('status: 403');
    });

    it('verifies CheckoutModal displays friendly banners for pending, failed, and unverified states', () => {
      expect(checkoutModalSource).toContain('Payment is currently pending or processing');
      expect(checkoutModalSource).toContain('Payment was not completed');
      expect(checkoutModalSource).toContain('Payment verification could not be completed');
      expect(checkoutModalSource).not.toContain('Edge Function returned a non-2xx status code');
    });
  });
});

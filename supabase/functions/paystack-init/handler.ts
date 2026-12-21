export type ServerPaystackEnv = 'staging' | 'production';

export type ServerEnvValidationResult =
  | { valid: true; appEnv: ServerPaystackEnv; paystackSecretKey: string }
  | { valid: false; status: number; error: string };

export type TransactionDomainValidationResult =
  | { valid: true; expectedDomain: 'test' | 'live' }
  | { valid: false; error: string };

export interface EdgeRequestLike {
  method: string;
  headers: { get(name: string): string | null };
  json(): Promise<any>;
}

export interface PaystackInitHandlerDeps {
  getEnv: (name: string) => string | undefined;
  createSupabaseClient: (url: string, serviceKey: string) => any;
  fetchFn: (input: string, init?: Record<string, any>) => Promise<any>;
  validatePaystackServerEnv: (
    rawAppEnv: string | undefined,
    rawSecretKey: string | undefined
  ) => ServerEnvValidationResult;
  validatePaystackTransactionDomain: (
    domain: unknown,
    appEnv: ServerPaystackEnv
  ) => TransactionDomainValidationResult;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: Record<string, any> | string, status = 200, isJson = true): any {
  const ResponseCtor = (globalThis as any).Response;
  if (isJson) {
    return new ResponseCtor(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  return new ResponseCtor(body, { status, headers: corsHeaders });
}

/**
 * Polls for an active initialized attempt when another concurrent worker is in-flight.
 */
async function pollForActiveSession(
  supabase: any,
  orderId: string,
  receiptToken: string | null,
  timeoutMs = 6000,
  intervalMs = 300
) {
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const { data, error } = await supabase.rpc('begin_or_reuse_payment_attempt', {
      p_order_id: orderId,
      p_receipt_token: receiptToken,
    });
    if (!error && data?.success && data.action === 'REUSE_ACTIVE') {
      return data;
    }
  }
  return null;
}

/**
 * Reconciles an ambiguous payment reservation against Paystack's verification REST endpoint.
 */
export async function reconcileAmbiguousTransaction(
  supabase: any,
  paystackSecretKey: string,
  appEnv: ServerPaystackEnv,
  reconcileTarget: any,
  deps: Pick<PaystackInitHandlerDeps, 'fetchFn' | 'validatePaystackTransactionDomain'>
) {
  const { transaction_id, reference, amount_in_kobo, order_id } = reconcileTarget;

  try {
    const verifyRes = await deps.fetchFn(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
        },
      }
    );

    const verifyData = await verifyRes.json();

    // 1. Transaction exists on Paystack
    if (verifyRes.ok && verifyData.status && verifyData.data) {
      const tx = verifyData.data;

      // Validate core financial invariants & Paystack transaction domain
      if (tx.reference !== reference) {
        throw new Error('Reference mismatch during payment reconciliation.');
      }
      if (Number(tx.amount) !== Number(amount_in_kobo)) {
        throw new Error('Amount mismatch during payment reconciliation.');
      }
      if (tx.currency !== 'NGN') {
        throw new Error('Currency mismatch during payment reconciliation.');
      }
      const domainCheck = deps.validatePaystackTransactionDomain(tx.domain, appEnv);
      if (!domainCheck.valid) {
        throw new Error(domainCheck.error);
      }

      // If customer has already successfully paid (e.g. via direct authorization link or SMS)
      if (tx.status === 'success') {
        const { data: settleRes, error: settleErr } = await supabase.rpc('settle_order_payment', {
          p_order_id: order_id,
          p_reference: reference,
          p_gateway: 'paystack',
          p_amount_in_kobo: amount_in_kobo,
          p_channel: tx.channel || 'unknown',
          p_metadata: { paystack_reconciliation: tx },
        });

        if (!settleErr && settleRes?.success) {
          return {
            success: true,
            isSettled: true,
            status: 'CONFIRMED',
            reference,
            amountInKobo: amount_in_kobo,
          };
        }
      }

      // If transaction exists and is initialized / pending / ongoing
      const recoveredAuthUrl = tx.authorization_url || `https://checkout.paystack.com/${tx.access_code || reference}`;
      const recoveredAccessCode = tx.access_code || reference;

      const { data: recoverRes, error: recoverErr } = await supabase.rpc('reconcile_payment_attempt', {
        p_transaction_id: transaction_id,
        p_outcome: 'RECOVERED',
        p_access_code: recoveredAccessCode,
        p_authorization_url: recoveredAuthUrl,
        p_gateway_response: tx,
      });

      if (!recoverErr && recoverRes?.success) {
        return {
          success: true,
          isReused: true,
          isRecovered: true,
          authorizationUrl: recoverRes.authorization_url,
          accessCode: recoverRes.access_code,
          reference: recoverRes.reference,
          amount: recoverRes.amount,
          amountInKobo: recoverRes.amount_in_kobo,
        };
      }
    }

    // 2. Paystack explicitly confirms that NO transaction exists for this reference
    if (
      !verifyRes.ok &&
      (verifyRes.status === 404 ||
        verifyRes.status === 400 ||
        verifyData?.message?.toLowerCase().includes('not found') ||
        verifyData?.message?.toLowerCase().includes('does not exist'))
    ) {
      await supabase.rpc('reconcile_payment_attempt', {
        p_transaction_id: transaction_id,
        p_outcome: 'NOT_FOUND_ON_GATEWAY',
        p_gateway_response: verifyData,
      });

      return {
        success: false,
        notFoundOnGateway: true,
        canRetry: true,
      };
    }

    // 3. Inconclusive response (500/502/504, unexpected payload, or gateway error)
    return {
      success: false,
      inconclusive: true,
      error: 'Payment provider status is inconclusive. Reservation retained to prevent duplicate sessions.',
    };
  } catch (err: any) {
    // Network failure contacting Paystack verification endpoint: outcome remains inconclusive
    return {
      success: false,
      inconclusive: true,
      error: err?.message || 'Network timeout during payment reconciliation.',
    };
  }
}

export function createPaystackInitHandler(deps: PaystackInitHandlerDeps) {
  return async (req: EdgeRequestLike): Promise<any> => {
    if (req.method === 'OPTIONS') {
      return jsonResponse('ok', 200, false);
    }

    try {
      const supabaseUrl = deps.getEnv('SUPABASE_URL');
      const supabaseServiceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');
      const rawPaystackSecretKey = deps.getEnv('PAYSTACK_SECRET_KEY');
      const rawAppEnv = deps.getEnv('APP_ENV');

      if (!supabaseUrl || !supabaseServiceKey) {
        return jsonResponse({ error: 'Supabase configuration missing.' }, 500);
      }

      const serverEnvCheck = deps.validatePaystackServerEnv(rawAppEnv, rawPaystackSecretKey);
      if (!serverEnvCheck.valid) {
        return jsonResponse({ error: serverEnvCheck.error }, serverEnvCheck.status);
      }
      const { paystackSecretKey, appEnv } = serverEnvCheck;

      const { orderId, receiptToken } = await req.json();

      if (!orderId) {
        return jsonResponse({ error: 'Order ID is required.' }, 400);
      }

      const supabase = deps.createSupabaseClient(supabaseUrl, supabaseServiceKey);

      // 1. Database-backed Reservation & Active Attempt Check
      let { data: initResolution, error: rpcErr } = await supabase.rpc('begin_or_reuse_payment_attempt', {
        p_order_id: orderId,
        p_receipt_token: receiptToken || null,
      });

      if (rpcErr || !initResolution) {
        return jsonResponse(
          { error: rpcErr?.message || 'Failed to resolve payment initialization.' },
          500
        );
      }

      if (!initResolution.success) {
        const statusCode = initResolution.error?.includes('Unauthorized')
          ? 403
          : initResolution.error?.includes('not found')
          ? 404
          : 400;

        return jsonResponse(
          { error: initResolution.error, status: initResolution.order_status },
          statusCode
        );
      }

      // 2. Active Session Reuse (within 15 minutes)
      if (initResolution.action === 'REUSE_ACTIVE') {
        return jsonResponse(
          {
            success: true,
            isReused: true,
            authorizationUrl: initResolution.authorization_url,
            accessCode: initResolution.access_code,
            reference: initResolution.reference,
            amount: initResolution.amount,
            amountInKobo: initResolution.amount_in_kobo,
          },
          200
        );
      }

      // 3. Ambiguous Attempt Reconciliation Flow
      if (initResolution.action === 'RECONCILIATION_REQUIRED') {
        const reconcileResult = await reconcileAmbiguousTransaction(
          supabase,
          paystackSecretKey,
          appEnv,
          initResolution,
          deps
        );

        if (reconcileResult.success) {
          if (reconcileResult.isSettled) {
            return jsonResponse(
              {
                success: true,
                isSettled: true,
                status: 'CONFIRMED',
                reference: reconcileResult.reference,
                amountInKobo: reconcileResult.amountInKobo,
              },
              200
            );
          }

          return jsonResponse(
            {
              success: true,
              isReused: true,
              isRecovered: true,
              authorizationUrl: reconcileResult.authorizationUrl,
              accessCode: reconcileResult.accessCode,
              reference: reconcileResult.reference,
              amount: reconcileResult.amount,
              amountInKobo: reconcileResult.amountInKobo,
            },
            200
          );
        }

        // If gateway confirmed reference does NOT exist, constraint was released. Re-attempt reservation!
        if (reconcileResult.notFoundOnGateway) {
          const retryRes = await supabase.rpc('begin_or_reuse_payment_attempt', {
            p_order_id: orderId,
            p_receipt_token: receiptToken || null,
          });

          if (retryRes.data?.success && retryRes.data.action === 'RESERVED') {
            initResolution = retryRes.data;
            // Continue to step 5 to initialize fresh transaction
          } else {
            return jsonResponse(
              { error: 'Previous transaction cleared. Please retry checkout.' },
              409
            );
          }
        } else {
          // Inconclusive: preserve reservation lock and prevent duplicate transactions
          return jsonResponse(
            {
              error: 'Payment transaction is currently in an ambiguous state and undergoing verification. Please retry in a few moments.',
              ambiguous: true,
            },
            504
          );
        }
      }

      // 4. Concurrent Request in Progress: Wait for winning worker to complete
      if (initResolution.action === 'RESERVATION_IN_PROGRESS') {
        const activeSession = await pollForActiveSession(supabase, orderId, receiptToken || null);
        if (activeSession) {
          return jsonResponse(
            {
              success: true,
              isReused: true,
              authorizationUrl: activeSession.authorization_url,
              accessCode: activeSession.access_code,
              reference: activeSession.reference,
              amount: activeSession.amount,
              amountInKobo: activeSession.amount_in_kobo,
            },
            200
          );
        }

        return jsonResponse(
          {
            error: 'Payment initialization is currently in progress. Please retry in a few seconds.',
            inProgress: true,
          },
          409
        );
      }

      // 5. This request OWNS the reservation (action === 'RESERVED')
      // No other worker can reach Paystack for this order while this reservation is held.
      const reservation = initResolution;
      const amountInKobo = reservation.total_in_kobo;
      const reference = reservation.reference;
      const email = reservation.guest_email || 'customer@aypizza.ng';

      let paystackData: any;
      try {
        const paystackRes = await deps.fetchFn('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email,
            amount: amountInKobo,
            currency: 'NGN',
            reference,
            callback_url: 'aypizza://payment-callback',
            metadata: {
              order_id: reservation.order_id,
              order_number: reservation.order_number,
              customer_id: reservation.customer_id,
              guest_name: reservation.guest_name,
              guest_phone: reservation.guest_phone,
              transaction_id: reservation.transaction_id,
              cancel_action: 'https://aypizza.ng/payment-cancel',
            },
          }),
        });

        paystackData = await paystackRes.json();

        if (!paystackRes.ok || !paystackData.status) {
          // Clean rejection by Paystack (e.g. invalid parameter) -> safe to fail
          await supabase.rpc('fail_payment_reservation', {
            p_transaction_id: reservation.transaction_id,
            p_reservation_token: reservation.reservation_token,
            p_error_message: paystackData?.message || 'Paystack rejected initialization',
          });

          return jsonResponse(
            {
              error: paystackData?.message || 'Failed to initialize payment with Paystack.',
            },
            400
          );
        }
      } catch (netErr: any) {
        // Ambiguous outcome: Network dropped or timed out contacting Paystack.
        // Do NOT treat timeout as proof that transaction was not created!
        // Mark as ambiguous and attempt immediate inline reconciliation.
        await supabase.rpc('mark_payment_ambiguous', {
          p_transaction_id: reservation.transaction_id,
          p_reservation_token: reservation.reservation_token,
          p_error_message: netErr?.message || 'Network timeout contacting Paystack',
        });

        const inlineReconcile = await reconcileAmbiguousTransaction(
          supabase,
          paystackSecretKey,
          appEnv,
          {
            transaction_id: reservation.transaction_id,
            reference: reservation.reference,
            amount_in_kobo: amountInKobo,
            order_id: reservation.order_id,
          },
          deps
        );

        if (inlineReconcile.success && !inlineReconcile.isSettled) {
          return jsonResponse(
            {
              success: true,
              isReused: true,
              isRecovered: true,
              authorizationUrl: inlineReconcile.authorizationUrl,
              accessCode: inlineReconcile.accessCode,
              reference: inlineReconcile.reference,
              amount: inlineReconcile.amount,
              amountInKobo: inlineReconcile.amountInKobo,
            },
            200
          );
        }

        return jsonResponse(
          {
            error: 'Network interruption during payment initialization. Outcome is currently ambiguous; please retry in a few moments.',
            ambiguous: true,
          },
          504
        );
      }

      // 6. Commit Payment Attempt (transitions 'initiating' -> 'initialized')
      const { data: commitResult, error: commitErr } = await supabase.rpc('commit_payment_attempt', {
        p_transaction_id: reservation.transaction_id,
        p_reservation_token: reservation.reservation_token,
        p_access_code: paystackData.data.access_code,
        p_authorization_url: paystackData.data.authorization_url,
        p_metadata: {
          paystack_channel_response: paystackData.data,
        },
      });

      if (commitErr || !commitResult?.success) {
        // If commit failed (e.g. database error), mark as ambiguous for reconciliation
        await supabase.rpc('mark_payment_ambiguous', {
          p_transaction_id: reservation.transaction_id,
          p_reservation_token: reservation.reservation_token,
          p_error_message: commitErr?.message || 'Commit RPC failed after provider success',
        });

        return jsonResponse(
          {
            error: 'Payment was initiated at processor but database persistence encountered an issue. Reconciling...',
            ambiguous: true,
          },
          500
        );
      }

      return jsonResponse(
        {
          success: true,
          isReused: false,
          authorizationUrl: commitResult.authorization_url,
          accessCode: commitResult.access_code,
          reference: commitResult.reference,
          amount: commitResult.amount,
          amountInKobo: commitResult.amount_in_kobo,
        },
        200
      );
    } catch (err: any) {
      return jsonResponse({ error: err.message || 'Internal server error.' }, 500);
    }
  };
}

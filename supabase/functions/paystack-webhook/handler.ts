export type ServerPaystackEnv = 'staging' | 'production';

export type ServerEnvValidationResult =
  | { valid: true; appEnv: ServerPaystackEnv; paystackSecretKey: string }
  | { valid: false; status: number; error: string };

export type TransactionDomainValidationResult =
  | { valid: true; expectedDomain: 'test' | 'live' }
  | { valid: false; error: string };

export interface EdgeTextRequestLike {
  method: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export interface SubtleCryptoLike {
  importKey: (...args: any[]) => Promise<any>;
  sign: (...args: any[]) => Promise<ArrayBuffer>;
}

export interface PaystackWebhookHandlerDeps {
  getEnv: (name: string) => string | undefined;
  createSupabaseClient: (url: string, serviceKey: string) => any;
  fetchFn: (input: string, init?: Record<string, any>) => Promise<any>;
  subtleCrypto: SubtleCryptoLike;
  validatePaystackServerEnv: (
    rawAppEnv: string | undefined,
    rawSecretKey: string | undefined
  ) => ServerEnvValidationResult;
  validatePaystackTransactionDomain: (
    domain: unknown,
    appEnv: ServerPaystackEnv
  ) => TransactionDomainValidationResult;
}

/**
 * Constant-time string comparison to prevent HMAC timing side-channel attacks.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function makeResponse(body: string, status: number, headers?: Record<string, string>): any {
  const ResponseCtor = (globalThis as any).Response;
  return new ResponseCtor(body, headers ? { status, headers } : { status });
}

export function createPaystackWebhookHandler(deps: PaystackWebhookHandlerDeps) {
  return async (req: EdgeTextRequestLike): Promise<any> => {
    if (req.method !== 'POST') {
      return makeResponse('Method Not Allowed', 405);
    }

    try {
      const rawPaystackSecretKey = deps.getEnv('PAYSTACK_SECRET_KEY');
      const rawAppEnv = deps.getEnv('APP_ENV');
      const supabaseUrl = deps.getEnv('SUPABASE_URL');
      const supabaseServiceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');

      if (!supabaseUrl || !supabaseServiceKey) {
        console.error('Server configuration missing for Paystack webhook.');
        return makeResponse('Server configuration missing', 500);
      }

      const serverEnvCheck = deps.validatePaystackServerEnv(rawAppEnv, rawPaystackSecretKey);
      if (!serverEnvCheck.valid) {
        console.error('Paystack webhook server environment invalid:', serverEnvCheck.error);
        return makeResponse(serverEnvCheck.error, serverEnvCheck.status);
      }
      const { paystackSecretKey, appEnv } = serverEnvCheck;

      const paystackSignature = req.headers.get('x-paystack-signature');
      if (!paystackSignature) {
        return makeResponse('Missing Paystack signature', 401);
      }

      // 1. Read raw request body for HMAC calculation
      const rawBody = await req.text();

      // 2. Compute HMAC-SHA512 using raw body
      const encoder = new TextEncoder();
      const keyData = encoder.encode(paystackSecretKey);
      const cryptoKey = await deps.subtleCrypto.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-512' },
        false,
        ['sign']
      );

      const signatureBuffer = await deps.subtleCrypto.sign(
        'HMAC',
        cryptoKey,
        encoder.encode(rawBody)
      );

      const computedSignature = Array.from(new Uint8Array(signatureBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      // 3. Timing-safe comparison
      if (!timingSafeEqual(computedSignature, paystackSignature)) {
        console.warn('Invalid Paystack webhook signature detected.');
        return makeResponse('Invalid webhook signature', 401);
      }

      const payload = JSON.parse(rawBody);
      const event = payload.event;
      const data = payload.data;

      const supabase = deps.createSupabaseClient(supabaseUrl, supabaseServiceKey);

      // 4. Process charge.success event
      if (event === 'charge.success') {
        const reference = data.reference;
        const amountInKobo = data.amount;
        const orderId = data.metadata?.order_id;
        const channel = data.channel || 'card';

        if (!orderId || !reference) {
          return makeResponse('Missing required transaction reference or order_id', 400);
        }

        if (data?.domain !== undefined) {
          const eventDomainCheck = deps.validatePaystackTransactionDomain(data.domain, appEnv);
          if (!eventDomainCheck.valid) {
            console.warn(`Webhook payload domain mismatch for ${reference}: ${eventDomainCheck.error}`);
            return makeResponse(eventDomainCheck.error, 400);
          }
        }

        // 5. Dual-Verification: Independently verify with Paystack REST API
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

        if (!verifyRes.ok || !verifyData.status) {
          console.error('Independent Paystack API verification failed:', verifyData.message);
          return makeResponse('Failed to independently verify transaction with Paystack API', 500);
        }

        const authoritativeTx = verifyData.data;

        // Ensure verified status is success, currency is NGN, and order_id matches
        if (authoritativeTx.status !== 'success') {
          console.warn(`Transaction ${reference} status is not success in Paystack: ${authoritativeTx.status}`);
          return makeResponse('Transaction not successful in Paystack ledger', 400);
        }

        if (authoritativeTx.currency !== 'NGN') {
          console.warn(`Transaction ${reference} currency mismatch: ${authoritativeTx.currency}`);
          return makeResponse('Invalid currency: NGN expected', 400);
        }

        const ledgerDomainCheck = deps.validatePaystackTransactionDomain(authoritativeTx.domain, appEnv);
        if (!ledgerDomainCheck.valid) {
          console.warn(`Transaction ${reference} domain mismatch: ${ledgerDomainCheck.error}`);
          return makeResponse(ledgerDomainCheck.error, 400);
        }

        if (authoritativeTx.amount !== amountInKobo) {
          console.warn(`Transaction ${reference} amount mismatch: payload ${amountInKobo} vs API ${authoritativeTx.amount}`);
          return makeResponse('Transaction amount mismatch', 400);
        }

        // 6. Authoritative settlement RPC (executed via service_role)
        const { data: settleResult, error: settleErr } = await supabase.rpc('settle_order_payment', {
          p_order_id: orderId,
          p_reference: reference,
          p_gateway: 'paystack',
          p_amount_in_kobo: amountInKobo,
          p_channel: authoritativeTx.channel || channel,
          p_metadata: authoritativeTx,
        });

        if (settleErr) {
          console.error('Database payment settlement error:', settleErr);
          // Return 500 so Paystack retries transient database hiccups
          return makeResponse('Database settlement error', 500);
        }

        return makeResponse(JSON.stringify({ received: true, result: settleResult }), 200, {
          'Content-Type': 'application/json',
        });
      }

      // Supported benign unhandled events (e.g. transfer.success, refund.processed)
      return makeResponse(JSON.stringify({ received: true, ignored_event: event }), 200, {
        'Content-Type': 'application/json',
      });
    } catch (err: any) {
      console.error('Paystack webhook processing exception:', err);
      return makeResponse('Internal error', 500);
    }
  };
}

/**
 * Fail-closed Paystack server environment & transaction-domain guards.
 * Shared cleanly across paystack-init, paystack-verify, and paystack-webhook.
 */

export type ServerPaystackEnv = 'staging' | 'production';

export type ServerEnvValidationResult =
  | {
      valid: true;
      appEnv: ServerPaystackEnv;
      paystackSecretKey: string;
    }
  | {
      valid: false;
      status: number;
      error: string;
    };

export type DomainValidationResult =
  | { valid: true; expectedDomain: 'test' | 'live' }
  | { valid: false; error: string };

const PAYSTACK_LIVE_SECRET_KEY_RE = /^sk_live_[A-Za-z0-9]{8,}$/;
const PAYSTACK_TEST_SECRET_KEY_RE = /^sk_test_[A-Za-z0-9]{8,}$/;

/**
 * Validates APP_ENV and PAYSTACK_SECRET_KEY alignment before any Paystack call or settlement.
 * Never embeds secret key values in returned error strings.
 */
export function validatePaystackServerEnv(
  rawAppEnv?: string | null,
  rawSecretKey?: string | null
): ServerEnvValidationResult {
  const env = typeof rawAppEnv === 'string' ? rawAppEnv.trim().toLowerCase() : '';
  if (!env) {
    return {
      valid: false,
      status: 500,
      error: 'Missing APP_ENV configuration on payment server.',
    };
  }

  if (env !== 'staging' && env !== 'production') {
    return {
      valid: false,
      status: 500,
      error: `Invalid APP_ENV '${env}' for payment processing; expected 'staging' or 'production'.`,
    };
  }

  const secretKey = typeof rawSecretKey === 'string' ? rawSecretKey.trim() : '';
  if (!secretKey || secretKey.toLowerCase().includes('placeholder')) {
    return {
      valid: false,
      status: 500,
      error: 'Paystack secret key is not configured on the server.',
    };
  }

  if (/^pk_(live|test)_/i.test(secretKey) || /^pk_/i.test(secretKey)) {
    return {
      valid: false,
      status: 500,
      error: 'Server PAYSTACK_SECRET_KEY must not be a public key (pk_*).',
    };
  }

  if (env === 'production') {
    if (secretKey.startsWith('sk_test_')) {
      return {
        valid: false,
        status: 500,
        error: 'Paystack secret key mismatch: production environment rejects test secret keys (sk_test_*).',
      };
    }
    if (!PAYSTACK_LIVE_SECRET_KEY_RE.test(secretKey)) {
      return {
        valid: false,
        status: 500,
        error: 'Malformed Paystack secret key for production environment (expected sk_live_*).',
      };
    }
  } else {
    if (secretKey.startsWith('sk_live_')) {
      return {
        valid: false,
        status: 500,
        error: 'Paystack secret key mismatch: staging environment rejects live secret keys (sk_live_*).',
      };
    }
    if (!PAYSTACK_TEST_SECRET_KEY_RE.test(secretKey)) {
      return {
        valid: false,
        status: 500,
        error: 'Malformed Paystack secret key for staging environment (expected sk_test_*).',
      };
    }
  }

  return {
    valid: true,
    appEnv: env,
    paystackSecretKey: secretKey,
  };
}

/**
 * Ensures Paystack transaction domain ('test' | 'live') strictly matches deployed APP_ENV.
 */
export function validatePaystackTransactionDomain(
  txDomain: unknown,
  appEnv: ServerPaystackEnv
): DomainValidationResult {
  const expectedDomain: 'test' | 'live' = appEnv === 'production' ? 'live' : 'test';
  const normalized = typeof txDomain === 'string' ? txDomain.trim().toLowerCase() : '';

  if (!normalized) {
    return {
      valid: false,
      error: `Missing Paystack transaction domain; expected '${expectedDomain}' for ${appEnv} environment.`,
    };
  }

  if (normalized !== expectedDomain) {
    return {
      valid: false,
      error: `Paystack transaction domain mismatch: received '${normalized}' in ${appEnv} environment (expected '${expectedDomain}').`,
    };
  }

  return { valid: true, expectedDomain };
}

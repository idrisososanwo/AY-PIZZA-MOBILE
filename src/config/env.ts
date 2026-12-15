/**
 * Safe, strictly validated environment configuration for AY Pizza Mobile
 * Exposes client-facing variables, fails closed on missing or mismatched envs,
 * and strictly guards against secret leakage.
 */

export type ValidAppEnv = 'development' | 'staging' | 'production';
export type AppEnvValue = ValidAppEnv | 'invalid';

export interface AppConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  paystackPublicKey: string;
  appEnv: AppEnvValue;
  hasValidAppEnv: boolean;
  isDevelopment: boolean;
  isStaging: boolean;
  isProduction: boolean;
}

export interface EnvironmentValidationInput {
  rawAppEnv?: string | null;
  rawSupabaseUrl?: string | null;
  rawSupabaseAnonKey?: string | null;
  rawPaystackPublicKey?: string | null;
}

export interface EnvironmentValidationResult {
  valid: boolean;
  appEnv: AppEnvValue;
  errors: string[];
}

export interface ParsedAppEnvironment {
  valid: boolean;
  env: AppEnvValue;
  isMissing: boolean;
  raw: string;
}

// Placeholder fallbacks used ONLY when fields are missing so module imports do not throw raw ReferenceErrors;
// runtime startup and payment paths fail closed via validateEnvironmentConfig().
const DEFAULT_SUPABASE_URL = 'https://placeholder-aypizza.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder-anon-key';
const DEFAULT_PAYSTACK_KEY = 'pk_test_placeholder_key';

const VALID_APP_ENVS: readonly ValidAppEnv[] = ['development', 'staging', 'production'];
const PAYSTACK_LIVE_PUBLIC_KEY_RE = /^pk_live_[A-Za-z0-9]{8,}$/;
const PAYSTACK_TEST_PUBLIC_KEY_RE = /^pk_test_[A-Za-z0-9]{8,}$/;

export function parseAppEnvironment(raw?: string | null): ParsedAppEnvironment {
  if (typeof raw !== 'string') {
    return { valid: false, env: 'invalid', isMissing: true, raw: '' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: false, env: 'invalid', isMissing: true, raw: '' };
  }
  if ((VALID_APP_ENVS as readonly string[]).includes(trimmed)) {
    return { valid: true, env: trimmed as ValidAppEnv, isMissing: false, raw: trimmed };
  }
  return { valid: false, env: 'invalid', isMissing: false, raw: trimmed };
}

function isValidSupabaseHttpsUrl(url: string): boolean {
  if (!url || url.includes('placeholder')) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co');
  } catch {
    return false;
  }
}

function isValidAnonJwt(key: string): boolean {
  if (!key || key.includes('placeholder') || key.length < 20) return false;
  if (/service_role/i.test(key)) return false;
  return key.split('.').length === 3;
}

export function validatePaystackPublicKeyForEnv(
  rawKey: string | undefined | null,
  env: AppEnvValue,
  options?: { allowUnsetInDevelopment?: boolean }
): { valid: boolean; error?: string } {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';

  // Client bundles must never carry secret keys
  if (/^sk_(live|test)_/i.test(key) || /^sk_/i.test(key)) {
    return {
      valid: false,
      error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY must not contain a Paystack secret key (sk_*).',
    };
  }

  if (env === 'invalid') {
    return {
      valid: false,
      error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY cannot be verified while EXPO_PUBLIC_APP_ENV is invalid or missing.',
    };
  }

  if (key.length === 0) {
    if (env === 'development' && options?.allowUnsetInDevelopment) {
      return { valid: true };
    }
    return {
      valid: false,
      error: `EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY is required in ${env} mode.`,
    };
  }

  if (key.toLowerCase().includes('placeholder')) {
    if (env === 'development' && options?.allowUnsetInDevelopment && key === DEFAULT_PAYSTACK_KEY) {
      return { valid: true };
    }
    return {
      valid: false,
      error: `EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY cannot use a placeholder value in ${env} mode.`,
    };
  }

  if (env === 'production') {
    if (key.startsWith('pk_test_')) {
      return {
        valid: false,
        error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY cannot use a test key (pk_test_) in production mode; a live key (pk_live_) is required.',
      };
    }
    if (!PAYSTACK_LIVE_PUBLIC_KEY_RE.test(key)) {
      return {
        valid: false,
        error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY is malformed for production mode (expected pk_live_*).',
      };
    }
    return { valid: true };
  }

  if (env === 'staging') {
    if (key.startsWith('pk_live_')) {
      return {
        valid: false,
        error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY cannot use a live key (pk_live_) in staging mode; a test key (pk_test_) is required.',
      };
    }
    if (!PAYSTACK_TEST_PUBLIC_KEY_RE.test(key)) {
      return {
        valid: false,
        error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY is malformed for staging mode (expected pk_test_*).',
      };
    }
    return { valid: true };
  }

  // Explicit 'development'
  if (key.startsWith('pk_live_')) {
    return {
      valid: false,
      error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY cannot use a live key (pk_live_) in development mode.',
    };
  }
  if (!PAYSTACK_TEST_PUBLIC_KEY_RE.test(key)) {
    return {
      valid: false,
      error: 'EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY is malformed for development mode (expected pk_test_*).',
    };
  }
  return { valid: true };
}

export function resolveEnvironmentConfig(input?: EnvironmentValidationInput): AppConfig {
  const rawAppEnv = input ? input.rawAppEnv : process.env.EXPO_PUBLIC_APP_ENV;
  const rawSupabaseUrl = input ? input.rawSupabaseUrl : process.env.EXPO_PUBLIC_SUPABASE_URL;
  const rawAnonKey = input ? input.rawSupabaseAnonKey : process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const rawPaystackKey = input ? input.rawPaystackPublicKey : process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY;

  const parsedEnv = parseAppEnvironment(rawAppEnv);
  const supabaseUrl =
    typeof rawSupabaseUrl === 'string' && rawSupabaseUrl.trim().length > 0
      ? rawSupabaseUrl.trim()
      : DEFAULT_SUPABASE_URL;
  const supabaseAnonKey =
    typeof rawAnonKey === 'string' && rawAnonKey.trim().length > 0
      ? rawAnonKey.trim()
      : DEFAULT_SUPABASE_ANON_KEY;
  const paystackPublicKey =
    typeof rawPaystackKey === 'string' && rawPaystackKey.trim().length > 0
      ? rawPaystackKey.trim()
      : DEFAULT_PAYSTACK_KEY;

  return {
    supabaseUrl,
    supabaseAnonKey,
    paystackPublicKey,
    appEnv: parsedEnv.env,
    hasValidAppEnv: parsedEnv.valid,
    isDevelopment: parsedEnv.valid && parsedEnv.env === 'development',
    isStaging: parsedEnv.valid && parsedEnv.env === 'staging',
    isProduction: parsedEnv.valid && parsedEnv.env === 'production',
  };
}

const initialRawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const initialRawAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const initialRawPaystackKey = process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY;
const initialRawAppEnv = process.env.EXPO_PUBLIC_APP_ENV;

export const Config: AppConfig = resolveEnvironmentConfig({
  rawAppEnv: initialRawAppEnv,
  rawSupabaseUrl: initialRawSupabaseUrl,
  rawSupabaseAnonKey: initialRawAnonKey,
  rawPaystackPublicKey: initialRawPaystackKey,
});

/**
 * Validates that EXPO_PUBLIC_APP_ENV and client credentials match the environment
 * cleanly without exposing secret values.
 */
export const validateEnvironmentConfig = (
  input?: EnvironmentValidationInput
): EnvironmentValidationResult => {
  const errors: string[] = [];

  if (input) {
    const parsedEnv = parseAppEnvironment(input.rawAppEnv);
    if (!parsedEnv.valid) {
      errors.push(
        parsedEnv.isMissing
          ? 'EXPO_PUBLIC_APP_ENV must be explicitly set to "development", "staging", or "production".'
          : `EXPO_PUBLIC_APP_ENV value "${parsedEnv.raw}" is invalid; expected "development", "staging", or "production".`
      );
      return { valid: false, appEnv: 'invalid', errors };
    }

    const env = parsedEnv.env;
    const rawUrl = typeof input.rawSupabaseUrl === 'string' ? input.rawSupabaseUrl.trim() : '';
    const rawAnon = typeof input.rawSupabaseAnonKey === 'string' ? input.rawSupabaseAnonKey.trim() : '';

    if (env === 'production' || env === 'staging') {
      if (!isValidSupabaseHttpsUrl(rawUrl)) {
        errors.push(`EXPO_PUBLIC_SUPABASE_URL must be configured with a valid HTTPS Supabase project URL in ${env} mode.`);
      }
      if (!isValidAnonJwt(rawAnon)) {
        errors.push(`EXPO_PUBLIC_SUPABASE_ANON_KEY must be configured with a valid Supabase anonymous key in ${env} mode.`);
      }
    } else if (/service_role/i.test(rawAnon)) {
      errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY must never contain a service_role key.');
    }

    const keyCheck = validatePaystackPublicKeyForEnv(input.rawPaystackPublicKey, env, {
      allowUnsetInDevelopment: env === 'development',
    });
    if (!keyCheck.valid && keyCheck.error) {
      errors.push(keyCheck.error);
    }

    return { valid: errors.length === 0, appEnv: env, errors };
  }

  // Validate active runtime Config (also honors in-place test overrides such as Config.appEnv / Config.isProduction)
  const parsedRuntimeEnv = parseAppEnvironment(
    Config.appEnv === 'invalid' ? undefined : Config.appEnv
  );
  const env: AppEnvValue = Config.isProduction
    ? 'production'
    : parsedRuntimeEnv.valid
    ? parsedRuntimeEnv.env
    : 'invalid';

  if (env === 'invalid' || (!Config.hasValidAppEnv && !Config.isProduction)) {
    const rawCheck = parseAppEnvironment(initialRawAppEnv);
    errors.push(
      rawCheck.isMissing
        ? 'EXPO_PUBLIC_APP_ENV must be explicitly set to "development", "staging", or "production".'
        : `EXPO_PUBLIC_APP_ENV value "${rawCheck.raw}" is invalid; expected "development", "staging", or "production".`
    );
    return { valid: false, appEnv: 'invalid', errors };
  }

  if (env === 'production' || env === 'staging') {
    if (!isValidSupabaseHttpsUrl(Config.supabaseUrl)) {
      errors.push(`EXPO_PUBLIC_SUPABASE_URL must be configured with a valid HTTPS Supabase project URL in ${env} mode.`);
    }
    if (!isValidAnonJwt(Config.supabaseAnonKey)) {
      errors.push(`EXPO_PUBLIC_SUPABASE_ANON_KEY must be configured with a valid Supabase anonymous key in ${env} mode.`);
    }
  } else if (/service_role/i.test(Config.supabaseAnonKey)) {
    errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY must never contain a service_role key.');
  }

  const keyInput =
    env === 'development' &&
    Config.paystackPublicKey === DEFAULT_PAYSTACK_KEY &&
    (!initialRawPaystackKey || initialRawPaystackKey.trim().length === 0)
      ? ''
      : Config.paystackPublicKey;

  const keyCheck = validatePaystackPublicKeyForEnv(keyInput, env, {
    allowUnsetInDevelopment: env === 'development',
  });
  if (!keyCheck.valid && keyCheck.error) {
    errors.push(keyCheck.error);
  }

  return { valid: errors.length === 0, appEnv: env, errors };
};

export const validateProductionConfig = validateEnvironmentConfig;

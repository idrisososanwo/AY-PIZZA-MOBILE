/**
 * Application Variant Configuration
 * Differentiates between Customer App ('customer') and Operations App ('ops').
 */

import Constants from 'expo-constants';

export type AppVariant = 'customer' | 'ops';

export const APP_VARIANTS = {
  CUSTOMER: 'customer' as const,
  OPS: 'ops' as const,
};

export const OPS_AUTH_STORAGE_KEY = 'sb-ay-pizza-ops-auth-token';

/**
 * Resolves the active application variant.
 * Priority order:
 * 1. Constants.expoConfig?.extra?.appVariant
 * 2. process.env.EXPO_PUBLIC_APP_VARIANT
 * 3. process.env.APP_VARIANT
 * Default fallback: 'customer'
 */
export function getAppVariant(): AppVariant {
  try {
    const extraVariant = Constants?.expoConfig?.extra?.appVariant;
    if (extraVariant === 'ops' || extraVariant === 'customer') {
      return extraVariant;
    }
  } catch {
    // If Constants is unavailable or uninitialized
  }

  const envPublicVariant = process.env.EXPO_PUBLIC_APP_VARIANT;
  if (envPublicVariant === 'ops' || envPublicVariant === 'customer') {
    return envPublicVariant;
  }

  const envVariant = process.env.APP_VARIANT;
  if (envVariant === 'ops' || envVariant === 'customer') {
    return envVariant;
  }

  return 'customer';
}

export function isOperationsApp(): boolean {
  return getAppVariant() === 'ops';
}

export function isCustomerApp(): boolean {
  return getAppVariant() === 'customer';
}

/**
 * Returns the Supabase auth storage key override for the current variant.
 * - Operations: 'sb-ay-pizza-ops-auth-token' (strictly isolates staff/rider sessions)
 * - Customer: undefined (preserves the default Supabase storage key, protecting existing logins)
 */
export function getAuthStorageKey(): string | undefined {
  return isOperationsApp() ? OPS_AUTH_STORAGE_KEY : undefined;
}

/**
 * Derives the effective storage key used in AsyncStorage for either app variant.
 */
export function getEffectiveAuthStorageKey(supabaseUrl?: string): string {
  if (isOperationsApp()) {
    return OPS_AUTH_STORAGE_KEY;
  }
  const url = supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const hostname = new URL(url).hostname;
      const ref = hostname.split('.')[0];
      if (ref) {
        return `sb-${ref}-auth-token`;
      }
    }
  } catch {
    // URL parsing fallback
  }
  return 'sb-placeholder-aypizza-auth-token';
}

export function getAppDisplayName(): string {
  return isOperationsApp() ? 'AY Pizza Operations' : 'AY Pizza';
}

export function getAppPackageName(): string {
  return isOperationsApp() ? 'ng.aypizza.ops' : 'ng.aypizza.app';
}


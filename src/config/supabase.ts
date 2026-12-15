/**
 * Supabase Client Initialization for AY Pizza Mobile Application
 * Configured with AsyncStorage for React Native session persistence and auto-refresh tokens.
 * Supports distinct auth storage partitions for Customer and Operations variants.
 */

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Config, validateEnvironmentConfig, type EnvironmentValidationResult } from './env';
import { getAuthStorageKey } from './app-variant';
import { Database } from '../types/database';

export const supabaseEnvironmentValidation: EnvironmentValidationResult = validateEnvironmentConfig();

if (!supabaseEnvironmentValidation.valid) {
  // Log sanitized error category messages only (never raw keys, tokens, or URLs)
  console.error(
    '[SupabaseConfig] Invalid environment configuration:',
    supabaseEnvironmentValidation.errors.join(' | ')
  );
}

const authStorageKey = getAuthStorageKey();

export const supabase = createClient<Database>(
  Config.supabaseUrl,
  Config.supabaseAnonKey,
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      ...(authStorageKey ? { storageKey: authStorageKey } : {}),
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  }
);

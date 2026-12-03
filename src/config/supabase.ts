/**
 * Supabase Client Initialization for AY Pizza Mobile Application
 * Configured with AsyncStorage for React Native session persistence and auto-refresh tokens.
 * Supports distinct auth storage partitions for Customer and Operations variants.
 */

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Config } from './env';
import { getAuthStorageKey } from './app-variant';
import { Database } from '../types/database';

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

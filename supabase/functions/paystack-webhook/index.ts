import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { crypto } from 'https://deno.land/std@0.177.0/crypto/mod.ts';
import {
  validatePaystackServerEnv,
  validatePaystackTransactionDomain,
} from '../_shared/paystack-env.ts';
import { createPaystackWebhookHandler } from './handler.ts';

const handler = createPaystackWebhookHandler({
  getEnv: (name: string) => Deno.env.get(name),
  createSupabaseClient: (url: string, serviceKey: string) => createClient(url, serviceKey),
  fetchFn: fetch,
  subtleCrypto: crypto.subtle,
  validatePaystackServerEnv,
  validatePaystackTransactionDomain,
});

serve(handler);

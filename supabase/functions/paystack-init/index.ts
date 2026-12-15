import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  validatePaystackServerEnv,
  validatePaystackTransactionDomain,
} from '../_shared/paystack-env.ts';
import { createPaystackInitHandler } from './handler.ts';

const handler = createPaystackInitHandler({
  getEnv: (name: string) => Deno.env.get(name),
  createSupabaseClient: (url: string, serviceKey: string) => createClient(url, serviceKey),
  fetchFn: fetch,
  validatePaystackServerEnv,
  validatePaystackTransactionDomain,
});

serve(handler);

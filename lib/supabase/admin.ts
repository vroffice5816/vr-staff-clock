import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseEnv } from '@/lib/env';

let client: SupabaseClient | null = null;

/**
 * Service-role client. Server only: it bypasses row-level security, and the database
 * gives no access at all to the public key, so every query goes through here after the
 * server has checked who the user is.
 */
export function db(): SupabaseClient {
  client ??= createClient(supabaseEnv.url, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

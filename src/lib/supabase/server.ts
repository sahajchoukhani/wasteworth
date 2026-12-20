import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { assertSupabaseEnv, inspectSupabaseEnv } from '@/lib/env';

let cachedAdminClient: SupabaseClient | null = null;
let cachedUrl: string | null = null;

export function isSupabaseConfigured(): boolean {
  return inspectSupabaseEnv().configured;
}

/**
 * Server-only Supabase client using the service role key.
 * NEVER import this file into a client component.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  const status = inspectSupabaseEnv();
  if (status.isolationError) {
    throw new Error(status.isolationError);
  }
  if (!status.configured) {
    if (status.allowLocalFallback) {
      return null;
    }
    // Throw a clear configuration error instead of silently falling back
    assertSupabaseEnv();
  }

  const { url, serviceRoleKey } = assertSupabaseEnv();
  if (!cachedAdminClient || cachedUrl !== url) {
    cachedAdminClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedUrl = url;
  }
  return cachedAdminClient;
}

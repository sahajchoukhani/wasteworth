import { createBrowserClient } from '@supabase/ssr';

/**
 * Browser-safe Supabase client using ONLY the public publishable/anon key.
 * Never references SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY.
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !publicKey) return null;
  return createBrowserClient(url, publicKey);
}

import crypto from 'crypto';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import {
  getRuntimeEnvironment,
  getSupabasePublicKey,
  getSupabaseUrl,
  inspectSupabaseEnv,
} from './env';
import { getSupabaseAdmin } from './supabase/server';

export const ADMIN_COOKIE_NAME = 'ww_studio_session';

export function getConfiguredPasscode(): string | null {
  const configured = process.env.ADMIN_PASSCODE?.trim();
  if (configured) return configured;

  // Never allow a hardcoded default passcode in production or preview
  const env = getRuntimeEnvironment();
  if (env === 'development' && process.env.WASTEWORTH_ALLOW_LOCAL_FALLBACK === 'true') {
    return 'WASTEWORTH2026';
  }
  return null;
}

export function signPasscodeToken(passcode: string): string {
  const secret = process.env.SESSION_SECRET?.trim() || passcode;
  const payload = 'ww-atelier-admin';
  const mac = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  return `${payload}.${mac}`;
}

export function verifyPasscodeToken(token: string, passcode: string): boolean {
  const expected = signPasscodeToken(passcode);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface AdminIdentity {
  userId: string | null;
  email: string;
  method: 'supabase' | 'passcode';
}

export async function getAuthenticatedAdminIdentity(): Promise<AdminIdentity | null> {
  try {
    const cookieStore = await cookies();

    // 1. Primary: Supabase Auth session verified against public.admin_users
    const envStatus = inspectSupabaseEnv();
    if (envStatus.configured) {
      const supabase = createServerClient(
        getSupabaseUrl(),
        getSupabasePublicKey(),
        {
          cookies: {
            getAll() {
              return cookieStore.getAll();
            },
            setAll() {},
          },
        }
      );
      const { data } = await supabase.auth.getUser();
      if (data?.user) {
        const adminDb = getSupabaseAdmin();
        if (adminDb) {
          const { data: adminRow } = await adminDb
            .from('admin_users')
            .select('user_id, email')
            .eq('user_id', data.user.id)
            .eq('role', 'admin')
            .maybeSingle();
          if (adminRow) {
            return {
              userId: data.user.id,
              email: String(adminRow.email || data.user.email || 'admin'),
              method: 'supabase',
            };
          }
        }
      }
    }

    // 2. Secondary (only when ADMIN_PASSCODE is explicitly set or local dev opt-in)
    const passcode = getConfiguredPasscode();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    if (!passcode || !token) return null;
    if (verifyPasscodeToken(token, passcode)) {
      return {
        userId: null,
        email: 'studio-passcode@local',
        method: 'passcode',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const identity = await getAuthenticatedAdminIdentity();
  return identity !== null;
}

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import {
  ADMIN_COOKIE_NAME,
  getConfiguredPasscode,
  isAdminAuthenticated,
  signPasscodeToken,
} from '@/lib/adminAuth';
import { inspectSupabaseEnv } from '@/lib/env';
import { checkRateLimit } from '@/lib/rateLimit';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  const envStatus = inspectSupabaseEnv();
  return NextResponse.json({
    authenticated,
    supabaseAuthEnabled: envStatus.configured,
    passcodeEnabled: Boolean(getConfiguredPasscode()),
  });
}

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(req, 'admin-login', 8, 15 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many sign-in attempts. Retry in ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      passcode?: string;
    };

    // 1. Supabase Auth email + password sign-in (recommended for production)
    if (body.email && body.password) {
      const envStatus = inspectSupabaseEnv();
      if (!envStatus.configured) {
        return NextResponse.json(
          { error: 'Supabase Auth is not configured in this environment.' },
          { status: 503 }
        );
      }

      const cookieStore = await cookies();
      const pendingCookies: Array<{
        name: string;
        value: string;
        options?: Record<string, unknown>;
      }> = [];

      const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
        {
          cookies: {
            getAll() {
              return cookieStore.getAll();
            },
            setAll(cookiesToSet) {
              cookiesToSet.forEach((c) => pendingCookies.push(c));
            },
          },
        }
      );

      const { data, error } = await supabase.auth.signInWithPassword({
        email: body.email.trim(),
        password: body.password,
      });

      if (error || !data?.user) {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      const adminDb = getSupabaseAdmin();
      const { data: adminRow } = adminDb
        ? await adminDb
            .from('admin_users')
            .select('user_id')
            .eq('user_id', data.user.id)
            .eq('role', 'admin')
            .maybeSingle()
        : { data: null };

      if (!adminRow) {
        await supabase.auth.signOut();
        return NextResponse.json(
          { error: 'This account is not authorized as a WasteWorth administrator.' },
          { status: 403 }
        );
      }

      const res = NextResponse.json({ authenticated: true, method: 'supabase' });
      pendingCookies.forEach(({ name, value, options }) => {
        res.cookies.set(name, value, {
          ...options,
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
        });
      });
      return res;
    }

    // 2. Studio passcode login (only when ADMIN_PASSCODE is explicitly configured or local dev fallback)
    const configuredPasscode = getConfiguredPasscode();
    const provided = (body.passcode || '').trim();
    if (!configuredPasscode) {
      return NextResponse.json(
        {
          error:
            'Passcode login is disabled in this environment. Sign in with your Supabase administrator account.',
        },
        { status: 403 }
      );
    }

    if (!provided || provided !== configuredPasscode) {
      return NextResponse.json(
        { error: 'Invalid studio passcode.' },
        { status: 401 }
      );
    }

    const res = NextResponse.json({ authenticated: true, method: 'passcode' });
    res.cookies.set(ADMIN_COOKIE_NAME, signPasscodeToken(configuredPasscode), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error('[api/admin/auth] error:', err);
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
}

export async function DELETE() {
  const cookieStore = await cookies();
  const envStatus = inspectSupabaseEnv();
  if (envStatus.configured) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {},
        },
      }
    );
    await supabase.auth.signOut().catch(() => {});
  }

  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(ADMIN_COOKIE_NAME);
  return res;
}

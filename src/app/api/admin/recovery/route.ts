import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  getSupabasePublicKey,
  getSupabaseUrl,
  inspectSupabaseEnv,
} from '@/lib/env';
import {
  checkRateLimitDistributed,
  isValidEmail,
  sanitizeText,
} from '@/lib/rateLimit';

function resolveAllowedResetOrigin(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.headers.get('x-forwarded-proto') || 'http';
  const host = req.headers.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export async function POST(req: NextRequest) {
  const limit = await checkRateLimitDistributed(req, 'admin-recovery', 5, 900_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many recovery requests. Retry in ${limit.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    );
  }

  try {
    const body = (await req.json()) as { email?: string };
    const email = sanitizeText(body.email, 160).toLowerCase();

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const envStatus = inspectSupabaseEnv();
    if (!envStatus.configured) {
      return NextResponse.json(
        { error: 'Authentication service is not configured.' },
        { status: 503 }
      );
    }

    const redirectTo = `${resolveAllowedResetOrigin(req)}/admin/reset-password`;
    const supabase = createClient(getSupabaseUrl(), getSupabasePublicKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Always return a generic 200 response to prevent account enumeration
    await supabase.auth.resetPasswordForEmail(email, { redirectTo }).catch(() => {});

    return NextResponse.json({
      success: true,
      message:
        'If an authorized administrator account exists for that email, a password recovery link has been sent.',
    });
  } catch (err) {
    console.error('[api/admin/recovery] error:', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json(
      {
        success: true,
        message:
          'If an authorized administrator account exists for that email, a password recovery link has been sent.',
      },
      { status: 200 }
    );
  }
}

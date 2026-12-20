import { NextRequest, NextResponse } from 'next/server';
import { SupabaseConfigError } from '@/lib/env';
import { checkRateLimit, sanitizeText } from '@/lib/rateLimit';
import { trackCustomerOrder } from '@/lib/storage';

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(req, 'order-track', 12, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many tracking requests. Retry in ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      referenceNumber?: string;
      trackingToken?: string;
      email?: string;
    };

    const referenceNumber = sanitizeText(body.referenceNumber, 40).toUpperCase();
    const trackingToken = sanitizeText(body.trackingToken, 64);
    const email = sanitizeText(body.email, 160).toLowerCase();

    if (!referenceNumber) {
      return NextResponse.json(
        { error: 'Please enter your order reference number.' },
        { status: 400 }
      );
    }

    if (!trackingToken && !email) {
      return NextResponse.json(
        {
          error:
            'Verification required. Provide either your private tracking code or the email used when submitting.',
        },
        { status: 400 }
      );
    }

    const order = await trackCustomerOrder(referenceNumber, {
      token: trackingToken || undefined,
      email: email || undefined,
    });

    if (!order) {
      // Deliberately generic error to avoid leaking whether a reference exists
      return NextResponse.json(
        {
          error:
            'No matching order found. Please check your reference number and verification code or email.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ order });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/track] config error:', err.message);
      return NextResponse.json(
        { error: 'Order tracking service is currently unavailable.' },
        { status: 503 }
      );
    }
    console.error('[api/track] error:', err);
    return NextResponse.json(
      { error: 'Could not look up order status.' },
      { status: 500 }
    );
  }
}

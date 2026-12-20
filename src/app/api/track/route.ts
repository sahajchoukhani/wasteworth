import { NextRequest, NextResponse } from 'next/server';
import { SupabaseConfigError } from '@/lib/env';
import { checkRateLimitDistributed, sanitizeText } from '@/lib/rateLimit';
import { trackCustomerOrder } from '@/lib/storage';

const TRACKING_TOKEN_RE = /^[A-F0-9]{24}$/;

export async function POST(req: NextRequest) {
  const ipLimit = await checkRateLimitDistributed(
    req,
    'order-track',
    8,
    60_000
  );
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `Too many tracking requests. Retry in ${ipLimit.retryAfterSec}s.` },
      {
        status: 429,
        headers: { 'Retry-After': String(ipLimit.retryAfterSec) },
      }
    );
  }

  try {
    const body = (await req.json()) as {
      referenceNumber?: string;
      trackingToken?: string;
      email?: string;
    };

    const referenceNumber = sanitizeText(body.referenceNumber, 40).toUpperCase();
    const trackingToken = sanitizeText(body.trackingToken, 64).toUpperCase();

    if (!referenceNumber) {
      return NextResponse.json(
        { error: 'Please enter your order reference number.' },
        { status: 400 }
      );
    }

    // Explicitly reject email-only or missing-token lookups: only the private high-entropy token authorizes access.
    if (!trackingToken) {
      return NextResponse.json(
        {
          error:
            'Your private 24-character tracking code is required. Email addresses alone cannot unlock order status.',
        },
        { status: 400 }
      );
    }

    if (!TRACKING_TOKEN_RE.test(trackingToken)) {
      return NextResponse.json(
        {
          error:
            'Invalid tracking code format. Please enter the 24-character code from your confirmation screen.',
        },
        { status: 400 }
      );
    }

    const refLimit = await checkRateLimitDistributed(
      req,
      'order-track-ref',
      10,
      600_000,
      referenceNumber
    );
    if (!refLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many verification attempts for this reference. Retry in ${refLimit.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(refLimit.retryAfterSec) },
        }
      );
    }

    const order = await trackCustomerOrder(referenceNumber, {
      token: trackingToken,
    });

    if (!order) {
      // Deliberately generic error to avoid leaking whether a reference exists
      return NextResponse.json(
        {
          error:
            'No matching order found. Please check your reference number and private tracking code.',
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

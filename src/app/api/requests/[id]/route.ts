import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { sanitizeText } from '@/lib/rateLimit';
import { updateCustomRequest } from '@/lib/storage';
import { parseNonNegativePrice } from '@/lib/validation';
import { RequestStatus } from '@/types/wasteworth';

const VALID_STATUSES: RequestStatus[] = [
  'NEW',
  'UNDER_REVIEW',
  'QUOTED',
  'ACCEPTED',
  'REJECTED',
  'IN_PRODUCTION',
  'COMPLETED',
];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    if (body.status && !VALID_STATUSES.includes(body.status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const est = parseNonNegativePrice(body.estimatedPrice);
    const fin = parseNonNegativePrice(body.finalQuotedPrice);
    if (!est.ok || !fin.ok) {
      return NextResponse.json(
        { error: 'Prices must be valid non-negative numbers.' },
        { status: 400 }
      );
    }

    const updated = await updateCustomRequest(id, {
      status: body.status,
      adminNotes:
        typeof body.adminNotes === 'string'
          ? sanitizeText(body.adminNotes, 1000)
          : undefined,
      estimatedPrice:
        body.estimatedPrice !== undefined ? est.value : undefined,
      finalQuotedPrice:
        body.finalQuotedPrice !== undefined ? fin.value : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    return NextResponse.json({ request: updated });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/requests PATCH] config error:', err.message);
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/requests PATCH] error:', err);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}

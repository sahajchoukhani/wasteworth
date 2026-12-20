import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import { SupabaseConfigError } from '@/lib/env';
import { sanitizeText } from '@/lib/rateLimit';
import {
  ALL_REQUEST_STATUSES,
  isValidStatusTransition,
} from '@/lib/statusTransitions';
import { updateCustomRequest } from '@/lib/storage';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { parseNonNegativePrice } from '@/lib/validation';
import { RequestStatus } from '@/types/wasteworth';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdminIdentity();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    if (body.status && !ALL_REQUEST_STATUSES.includes(body.status as RequestStatus)) {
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

    // Server-side transition guard
    let previousStatus: RequestStatus | null = null;
    if (body.status) {
      const sb = getSupabaseAdmin();
      if (sb) {
        const { data: current } = await sb
          .from('customization_requests')
          .select('status')
          .eq('id', id)
          .maybeSingle();
        if (!current) {
          return NextResponse.json({ error: 'Request not found' }, { status: 404 });
        }
        previousStatus = current.status as RequestStatus;
        if (!isValidStatusTransition(previousStatus, body.status as RequestStatus)) {
          return NextResponse.json(
            {
              error: `Status transition from ${previousStatus} to ${body.status} is not allowed.`,
            },
            { status: 409 }
          );
        }
      }
    }

    const updated = await updateCustomRequest(id, {
      status: body.status,
      adminNotes:
        typeof body.adminNotes === 'string'
          ? sanitizeText(body.adminNotes, 1000)
          : undefined,
      customerUpdateNote:
        typeof body.customerUpdateNote === 'string'
          ? sanitizeText(body.customerUpdateNote, 600)
          : undefined,
      estimatedPrice:
        body.estimatedPrice !== undefined ? est.value : undefined,
      finalQuotedPrice:
        body.finalQuotedPrice !== undefined ? fin.value : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    await recordAdminAuditLog({
      actorUserId: admin.userId,
      actorEmail: admin.email,
      action:
        previousStatus && body.status && previousStatus !== body.status
          ? 'request.status_changed'
          : 'request.updated',
      entityType: 'request',
      entityId: id,
      entityRef: updated.referenceNumber,
      metadata: {
        fromStatus: previousStatus,
        toStatus: updated.status,
        hasCustomerUpdateNote: typeof body.customerUpdateNote === 'string',
        estimatedPriceUpdated: body.estimatedPrice !== undefined,
        finalQuotedPriceUpdated: body.finalQuotedPrice !== undefined,
      },
    });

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

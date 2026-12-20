import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import { SupabaseConfigError } from '@/lib/env';
import { sanitizeText } from '@/lib/rateLimit';
import {
  ALL_REQUEST_STATUSES,
  isValidStatusTransition,
} from '@/lib/statusTransitions';
import { updateDecorEnquiry } from '@/lib/storage';
import { getSupabaseAdmin } from '@/lib/supabase/server';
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

    let previousStatus: RequestStatus | null = null;
    if (body.status) {
      const sb = getSupabaseAdmin();
      if (sb) {
        const { data: current } = await sb
          .from('decor_enquiries')
          .select('status')
          .eq('id', id)
          .maybeSingle();
        if (!current) {
          return NextResponse.json({ error: 'Enquiry not found' }, { status: 404 });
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

    const updated = await updateDecorEnquiry(id, {
      status: body.status,
      adminNotes:
        typeof body.adminNotes === 'string'
          ? sanitizeText(body.adminNotes, 1000)
          : undefined,
      customerUpdateNote:
        typeof body.customerUpdateNote === 'string'
          ? sanitizeText(body.customerUpdateNote, 600)
          : undefined,
      eventType:
        typeof body.eventType === 'string'
          ? sanitizeText(body.eventType, 120)
          : undefined,
      eventDate:
        body.eventDate === null || body.eventDate === ''
          ? null
          : typeof body.eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate)
          ? body.eventDate
          : undefined,
      eventLocation:
        typeof body.eventLocation === 'string'
          ? sanitizeText(body.eventLocation, 160)
          : undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Enquiry not found' }, { status: 404 });
    }

    await recordAdminAuditLog({
      actorUserId: admin.userId,
      actorEmail: admin.email,
      action:
        previousStatus && body.status && previousStatus !== body.status
          ? 'decor_enquiry.status_changed'
          : 'decor_enquiry.updated',
      entityType: 'decor_enquiry',
      entityId: id,
      entityRef: updated.referenceNumber,
      metadata: {
        fromStatus: previousStatus,
        toStatus: updated.status,
      },
    });

    return NextResponse.json({ enquiry: updated });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/decor-enquiries PATCH] config error:', err.message);
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/decor-enquiries PATCH] error:', err);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}

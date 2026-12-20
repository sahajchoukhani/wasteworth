import { NextRequest, NextResponse } from 'next/server';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import {
  createAdminNotification,
  enqueueNotification,
} from '@/lib/email/outbox';
import { paiseToInr } from '@/lib/money';
import { checkRateLimitDistributed, sanitizeText } from '@/lib/rateLimit';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { hashTrackingToken, safeEqual } from '@/lib/tracking';

const TRACKING_TOKEN_RE = /^[A-F0-9]{24}$/;

export async function POST(req: NextRequest) {
  const limit = await checkRateLimitDistributed(req, 'quote-decision', 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${limit.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    );
  }

  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        { error: 'Service temporarily unavailable.' },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      referenceNumber?: string;
      trackingToken?: string;
      quotationId?: string;
      version?: number;
      decision?: 'ACCEPTED' | 'DECLINED';
      feedback?: string;
    };

    const referenceNumber = sanitizeText(body.referenceNumber, 40).toUpperCase();
    const trackingToken = sanitizeText(body.trackingToken, 64).toUpperCase();
    const quotationId = sanitizeText(body.quotationId, 64);
    const decision = body.decision;
    const feedback = sanitizeText(body.feedback, 600);

    if (!referenceNumber || !TRACKING_TOKEN_RE.test(trackingToken)) {
      return NextResponse.json(
        { error: 'Valid reference number and 24-character tracking code are required.' },
        { status: 400 }
      );
    }
    if (!quotationId || (decision !== 'ACCEPTED' && decision !== 'DECLINED')) {
      return NextResponse.json(
        { error: 'Quotation ID and valid decision (ACCEPTED or DECLINED) are required.' },
        { status: 400 }
      );
    }

    // Determine parent record (supports both WW-... requests and WWF-... B2B enquiries)
    const isDecor = referenceNumber.startsWith('WWF-');
    const parentTable = isDecor ? 'decor_enquiries' : 'customization_requests';
    const parentFk = isDecor ? 'decor_enquiry_id' : 'request_id';

    const { data: parentRow } = await sb
      .from(parentTable)
      .select('id, reference_number, status, email, customer_name, tracking_token_hash')
      .eq('reference_number', referenceNumber)
      .maybeSingle();

    if (!parentRow || !parentRow.tracking_token_hash) {
      return NextResponse.json(
        { error: 'No matching order found. Check your reference and tracking code.' },
        { status: 404 }
      );
    }

    if (!safeEqual(hashTrackingToken(trackingToken), String(parentRow.tracking_token_hash))) {
      return NextResponse.json(
        { error: 'No matching order found. Check your reference and tracking code.' },
        { status: 404 }
      );
    }

    if (parentRow.status === 'CANCELLED' || parentRow.status === 'REJECTED') {
      return NextResponse.json(
        { error: 'Cannot respond to a cancelled or rejected order.' },
        { status: 409 }
      );
    }

    // Fetch quotation and confirm it belongs to this parent
    const { data: quote } = await sb
      .from('quotations')
      .select('*')
      .eq('id', quotationId)
      .eq(parentFk, parentRow.id)
      .maybeSingle();

    if (!quote) {
      return NextResponse.json(
        { error: 'Quotation not found for this order.' },
        { status: 404 }
      );
    }

    if (typeof body.version === 'number' && Number(quote.version || 1) !== body.version) {
      return NextResponse.json(
        { error: 'This quotation has been updated. Please refresh to view the latest version.' },
        { status: 409 }
      );
    }

    if (quote.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: `This quotation is no longer active (current state: ${quote.status}).` },
        { status: 409 }
      );
    }

    if (quote.valid_until) {
      const today = new Date().toISOString().slice(0, 10);
      if (String(quote.valid_until) < today) {
        await sb
          .from('quotations')
          .update({ status: 'EXPIRED' })
          .eq('id', quote.id)
          .eq('status', 'ACTIVE');
        return NextResponse.json(
          { error: 'This quotation has expired. Please request a refreshed quote from the studio.' },
          { status: 409 }
        );
      }
    }

    // Atomic conditional update so concurrent clicks allow exactly ONE winner
    const decisionAt = new Date().toISOString();
    const { data: updatedRows, error: updateErr } = await sb
      .from('quotations')
      .update({
        status: decision,
        decision_at: decisionAt,
        customer_feedback: feedback,
      })
      .eq('id', quote.id)
      .eq('status', 'ACTIVE')
      .select('id, status, version, decision_at');

    if (updateErr) throw new Error(updateErr.message);
    if (!updatedRows || updatedRows.length !== 1) {
      return NextResponse.json(
        { error: 'A decision has already been recorded for this quotation.' },
        { status: 409 }
      );
    }

    const nextParentStatus = decision === 'ACCEPTED' ? 'ACCEPTED' : 'UNDER_REVIEW';
    await sb
      .from(parentTable)
      .update({
        status: nextParentStatus,
        customer_update_note:
          decision === 'ACCEPTED'
            ? 'Quotation accepted — no online payment has been charged. Our studio will contact you with next steps.'
            : 'Quotation declined — our studio will review your feedback and follow up.',
      })
      .eq('id', parentRow.id);

    const totalInr = paiseToInr(Number(quote.final_total_paise || 0));
    await Promise.all([
      recordAdminAuditLog({
        actorUserId: null,
        actorEmail: 'customer-tracker',
        action:
          decision === 'ACCEPTED' ? 'quotation.accepted' : 'quotation.declined',
        entityType: 'quotation',
        entityId: String(quote.id),
        entityRef: referenceNumber,
        metadata: {
          version: Number(quote.version || 1),
          finalTotalInr: totalInr,
          hasFeedback: Boolean(feedback),
        },
      }),
      createAdminNotification({
        kind: decision === 'ACCEPTED' ? 'quotation_accepted' : 'quotation_declined',
        title: `Quotation ${decision === 'ACCEPTED' ? 'accepted' : 'declined'} (${referenceNumber})`,
        message: `${parentRow.customer_name} ${decision.toLowerCase()} quotation v${quote.version || 1} (₹${totalInr.toFixed(2)}).`,
        entityType: 'quotation',
        entityId: String(quote.id),
        entityRef: referenceNumber,
      }),
      enqueueNotification({
        idempotencyKey: `quote-decision:${quote.id}:${decision}`,
        eventType:
          decision === 'ACCEPTED' ? 'QUOTATION_ACCEPTED' : 'QUOTATION_DECLINED',
        recipientEmail: String(parentRow.email),
        entityType: 'quotation',
        entityId: String(quote.id),
        entityRef: referenceNumber,
        templateData: {
          customerName: String(parentRow.customer_name),
          statusLabel: decision === 'ACCEPTED' ? 'Accepted' : 'Under Review',
          quotedTotalInr: totalInr,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      decision,
      decisionAt,
      parentStatus: nextParentStatus,
      paymentCharged: false,
    });
  } catch (err) {
    console.error('[api/track/decision] error:', err);
    return NextResponse.json(
      { error: 'Unable to record quotation decision.' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import { enqueueNotification } from '@/lib/email/outbox';
import { SupabaseConfigError } from '@/lib/env';
import {
  calculateQuotationPaise,
  paiseToInr,
  parseInrToPaise,
} from '@/lib/money';
import { sanitizeText } from '@/lib/rateLimit';
import { getSupabaseAdmin } from '@/lib/supabase/server';

function mapQuotationRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    requestId: row.request_id ? String(row.request_id) : null,
    decorEnquiryId: row.decor_enquiry_id ? String(row.decor_enquiry_id) : null,
    basePricePaise: Number(row.base_price_paise || 0),
    customizationFeePaise: Number(row.customization_fee_paise || 0),
    materialFeePaise: Number(row.material_fee_paise || 0),
    discountPaise: Number(row.discount_paise || 0),
    shippingFeePaise: Number(row.shipping_fee_paise || 0),
    finalTotalPaise: Number(row.final_total_paise || 0),
    currency: 'INR' as const,
    validUntil: row.valid_until ? String(row.valid_until) : null,
    customerNotes: String(row.customer_notes || ''),
    internalNotes: String(row.internal_notes || ''),
    createdByEmail: String(row.created_by_email || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function GET(req: NextRequest) {
  const admin = await getAuthenticatedAdminIdentity();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        { error: 'Supabase backend is not configured.' },
        { status: 503 }
      );
    }

    const requestId = req.nextUrl.searchParams.get('requestId');
    const decorEnquiryId = req.nextUrl.searchParams.get('decorEnquiryId');

    let query = sb
      .from('quotations')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (requestId) query = query.eq('request_id', requestId);
    if (decorEnquiryId) query = query.eq('decor_enquiry_id', decorEnquiryId);

    const { data, error } = await query;
    if (error) {
      // Clear hint if migration 006 has not been applied yet
      if (error.code === '42P01' || error.message.includes('quotations')) {
        return NextResponse.json({
          quotations: [],
          migrationRequired: true,
          message: 'Apply migration 006_admin_quotations_and_audit.sql to enable persistent quotations.',
        });
      }
      throw new Error(error.message);
    }

    return NextResponse.json({
      quotations: (data || []).map(mapQuotationRow),
      migrationRequired: false,
    });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/admin/quotations GET] error:', err);
    return NextResponse.json(
      { error: 'Failed to load quotations.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdminIdentity();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        { error: 'Supabase backend is not configured.' },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      requestId?: string;
      decorEnquiryId?: string;
      basePriceInr?: unknown;
      customizationFeeInr?: unknown;
      materialFeeInr?: unknown;
      discountInr?: unknown;
      shippingFeeInr?: unknown;
      validUntil?: string;
      customerNotes?: string;
      internalNotes?: string;
      markQuoted?: boolean;
    };

    const requestId = body.requestId?.trim() || null;
    const decorEnquiryId = body.decorEnquiryId?.trim() || null;

    if ((requestId ? 1 : 0) + (decorEnquiryId ? 1 : 0) !== 1) {
      return NextResponse.json(
        { error: 'Provide exactly one of requestId or decorEnquiryId.' },
        { status: 400 }
      );
    }

    const basePricePaise = parseInrToPaise(body.basePriceInr);
    const customizationFeePaise = parseInrToPaise(body.customizationFeeInr);
    const materialFeePaise = parseInrToPaise(body.materialFeeInr);
    const discountPaise = parseInrToPaise(body.discountInr);
    const shippingFeePaise = parseInrToPaise(body.shippingFeeInr);

    if (
      basePricePaise === null ||
      customizationFeePaise === null ||
      materialFeePaise === null ||
      discountPaise === null ||
      shippingFeePaise === null
    ) {
      return NextResponse.json(
        { error: 'All quotation amounts must be valid non-negative INR values.' },
        { status: 400 }
      );
    }

    const calc = calculateQuotationPaise({
      basePricePaise,
      customizationFeePaise,
      materialFeePaise,
      discountPaise,
      shippingFeePaise,
    });
    if (!calc.ok) {
      return NextResponse.json({ error: calc.error }, { status: 400 });
    }

    const validUntil =
      body.validUntil && /^\d{4}-\d{2}-\d{2}$/.test(body.validUntil)
        ? body.validUntil
        : null;

    // Version quotations and supersede prior active quotation for the same parent
    let nextVersion = 1;
    const parentCol = requestId ? 'request_id' : 'decor_enquiry_id';
    const parentVal = requestId || decorEnquiryId;
    const { data: priorQuotes } = await sb
      .from('quotations')
      .select('id, version, status')
      .eq(parentCol, parentVal)
      .order('version', { ascending: false })
      .limit(5);

    const isUpdate = Boolean(priorQuotes && priorQuotes.length > 0);
    if (isUpdate && priorQuotes) {
      nextVersion = Number(priorQuotes[0].version || 1) + 1;
      await sb
        .from('quotations')
        .update({ status: 'SUPERSEDED' })
        .eq(parentCol, parentVal)
        .eq('status', 'ACTIVE');
    }

    const { data, error } = await sb
      .from('quotations')
      .insert({
        request_id: requestId,
        decor_enquiry_id: decorEnquiryId,
        base_price_paise: basePricePaise,
        customization_fee_paise: customizationFeePaise,
        material_fee_paise: materialFeePaise,
        discount_paise: discountPaise,
        shipping_fee_paise: shippingFeePaise,
        final_total_paise: calc.finalTotalPaise,
        currency: 'INR',
        valid_until: validUntil,
        customer_notes: sanitizeText(body.customerNotes, 800),
        internal_notes: sanitizeText(body.internalNotes, 800),
        created_by_user_id: admin.userId,
        created_by_email: admin.email,
        version: nextVersion,
        status: 'ACTIVE',
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '42P01') {
        return NextResponse.json(
          {
            error:
              'Quotations table not found. Apply supabase/migrations/006_admin_quotations_and_audit.sql first.',
          },
          { status: 503 }
        );
      }
      throw new Error(error.message);
    }

    let entityRef = '';
    let recipientEmail = '';
    let recipientName = '';
    if (requestId) {
      const finalInr = paiseToInr(calc.finalTotalPaise);
      const patch: Record<string, unknown> = { final_quoted_price: finalInr };
      if (body.markQuoted !== false) patch.status = 'QUOTED';
      const { data: reqRow } = await sb
        .from('customization_requests')
        .update(patch)
        .eq('id', requestId)
        .select('reference_number, email, customer_name')
        .maybeSingle();
      entityRef = String(reqRow?.reference_number || requestId);
      recipientEmail = String(reqRow?.email || '');
      recipientName = String(reqRow?.customer_name || '');
    } else if (decorEnquiryId) {
      const patch: Record<string, unknown> = {};
      if (body.markQuoted !== false) patch.status = 'QUOTED';
      const { data: decRow } = await sb
        .from('decor_enquiries')
        .update(patch)
        .eq('id', decorEnquiryId)
        .select('reference_number, email, customer_name')
        .maybeSingle();
      entityRef = String(decRow?.reference_number || decorEnquiryId);
      recipientEmail = String(decRow?.email || '');
      recipientName = String(decRow?.customer_name || '');
    }

    if (recipientEmail) {
      await enqueueNotification({
        idempotencyKey: `quote-v${nextVersion}:${data.id}`,
        eventType: isUpdate ? 'QUOTATION_UPDATED' : 'QUOTATION_PREPARED',
        recipientEmail,
        entityType: 'quotation',
        entityId: String(data.id),
        entityRef,
        templateData: {
          customerName: recipientName,
          statusLabel: 'Quoted',
          quotedTotalInr: paiseToInr(calc.finalTotalPaise),
          validUntil,
          customerNote: sanitizeText(body.customerNotes, 500),
        },
      });
    }

    await recordAdminAuditLog({
      actorUserId: admin.userId,
      actorEmail: admin.email,
      action: 'quotation.created',
      entityType: 'quotation',
      entityId: String(data.id),
      entityRef,
      metadata: {
        parentType: requestId ? 'request' : 'decor_enquiry',
        parentId: requestId || decorEnquiryId,
        finalTotalInr: paiseToInr(calc.finalTotalPaise),
        validUntil,
        markedQuoted: body.markQuoted !== false,
      },
    });

    return NextResponse.json(
      { quotation: mapQuotationRow(data) },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/admin/quotations POST] error:', err);
    return NextResponse.json(
      { error: 'Failed to create quotation.' },
      { status: 500 }
    );
  }
}

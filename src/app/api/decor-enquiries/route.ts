import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { checkRateLimit, isValidEmail, sanitizeText } from '@/lib/rateLimit';
import {
  AssetOwnershipError,
  getBackendMode,
  listDecorEnquiriesWithSignedUrls,
  saveDecorEnquiry,
} from '@/lib/storage';
import { isSafeStoragePath } from '@/lib/validation';
import { getUploadSessionHash } from '@/lib/uploadSession';
import { generateTrackingToken, hashTrackingToken } from '@/lib/tracking';
import {
  createAdminNotification,
  enqueueNotification,
} from '@/lib/email/outbox';

export async function GET() {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json(
      { error: 'Unauthorized. Administrator authentication required.' },
      { status: 401 }
    );
  }
  try {
    const enquiries = await listDecorEnquiriesWithSignedUrls();
    return NextResponse.json({
      enquiries,
      backendMode: getBackendMode(),
    });
  } catch (err) {
    if (err instanceof AssetOwnershipError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SupabaseConfigError) {
      console.error('[api/decor-enquiries GET] config error:', err.message);
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/decor-enquiries GET] error:', err);
    return NextResponse.json(
      { error: 'Failed to load decor enquiries.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(req, 'decor-enquiries', 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Please retry in ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();

    const organizationName = sanitizeText(body.organizationName, 160);
    const productType = sanitizeText(body.productType, 120);
    const approximateQuantity = sanitizeText(body.approximateQuantity, 60);
    const contactName = sanitizeText(body.contactName, 120);
    const email = sanitizeText(body.email, 160);
    const phone = sanitizeText(body.phone, 40);

    if (
      !organizationName ||
      !productType ||
      !approximateQuantity ||
      !contactName ||
      !isValidEmail(email) ||
      phone.length < 7
    ) {
      return NextResponse.json(
        { error: 'Please complete all required organization and contact fields.' },
        { status: 400 }
      );
    }

    const logoPath = isSafeStoragePath(body.logoPath)
      ? body.logoPath
      : undefined;

    const trackingToken = generateTrackingToken();
    const trackingTokenHash = hashTrackingToken(trackingToken);

    const saved = await saveDecorEnquiry({
      organizationName,
      productType,
      approximateQuantity,
      logoPath,
      logoName: sanitizeText(body.logoName, 120) || undefined,
      colourPreferences:
        sanitizeText(body.colourPreferences, 160) || 'Deep Ocean Teal & Brass',
      designPreferences: sanitizeText(body.designPreferences, 500),
      budgetRange: sanitizeText(body.budgetRange, 100) || 'To be discussed',
      specialInstructions: sanitizeText(body.specialInstructions, 500),
      contactName,
      email,
      phone,
      city: sanitizeText(body.city, 80),
      trackingTokenHash,
    }, getUploadSessionHash(req));

    await Promise.all([
      enqueueNotification({
        idempotencyKey: `decor-received:${saved.id}`,
        eventType: 'B2B_ENQUIRY_RECEIVED',
        recipientEmail: email,
        entityType: 'decor_enquiry',
        entityId: saved.id,
        entityRef: saved.referenceNumber,
        templateData: {
          customerName: contactName,
          statusLabel: 'Submitted',
        },
      }),
      createAdminNotification({
        kind: 'new_decor_enquiry',
        title: `New B2B enquiry ${saved.referenceNumber}`,
        message: `${organizationName} enquired about ${productType} (qty: ${approximateQuantity}).`,
        entityType: 'decor_enquiry',
        entityId: saved.id,
        entityRef: saved.referenceNumber,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        referenceNumber: saved.referenceNumber,
        trackingToken,
        enquiry: saved,
        backendMode: getBackendMode(),
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AssetOwnershipError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SupabaseConfigError) {
      console.error('[api/decor-enquiries POST] config error:', err.message);
      return NextResponse.json(
        {
          error:
            'Database backend is not configured in this environment. Please try again later.',
          code: err.code,
        },
        { status: 503 }
      );
    }
    console.error('[api/decor-enquiries POST] error:', err);
    return NextResponse.json(
      { error: 'Unable to submit enquiry. Please retry.' },
      { status: 500 }
    );
  }
}

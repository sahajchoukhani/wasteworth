import { NextRequest, NextResponse } from 'next/server';
import { SupabaseConfigError } from '@/lib/env';
import { checkRateLimit } from '@/lib/rateLimit';
import { verifyUploadedObjectMagicBytes } from '@/lib/storage';
import { isSafeStoragePath } from '@/lib/validation';

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(req, 'uploads-verify', 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      storagePath?: string;
      expectedMime?: string;
      bucket?: string;
    };

    if (!isSafeStoragePath(body.storagePath)) {
      return NextResponse.json(
        { error: 'Invalid storage path.' },
        { status: 400 }
      );
    }

    const bucket =
      body.bucket === 'product-images' ? 'product-images' : 'customer-uploads';

    const result = await verifyUploadedObjectMagicBytes(
      bucket,
      body.storagePath,
      body.expectedMime
    );

    if (!result.verified) {
      return NextResponse.json(
        { error: result.error || 'Uploaded file failed security verification.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      verified: true,
      storagePath: body.storagePath,
      mimeType: result.mimeType,
      publicUrl: result.publicUrl,
    });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/uploads/verify] config error:', err.message);
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    console.error('[api/uploads/verify] error:', err);
    return NextResponse.json(
      { error: 'Could not verify uploaded file.' },
      { status: 500 }
    );
  }
}

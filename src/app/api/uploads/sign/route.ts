import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { checkRateLimit } from '@/lib/rateLimit';
import { createSignedUploadSlot } from '@/lib/storage';
import {
  attachUploadSessionCookie,
  ensureUploadSession,
} from '@/lib/uploadSession';
import { UploadFolder, validateUploadMetadata } from '@/lib/validation';

const MAX_CUSTOMER_BYTES = 4 * 1024 * 1024;
const MAX_PRODUCT_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(req, 'uploads-sign', 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many upload requests. Retry in ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      fileName?: string;
      mimeType?: string;
      sizeBytes?: number;
      folder?: string;
    };

    const folder: UploadFolder =
      body.folder === 'logos'
        ? 'logos'
        : body.folder === 'references'
        ? 'references'
        : body.folder === 'products'
        ? 'products'
        : 'materials';

    if (folder === 'products') {
      const authed = await isAdminAuthenticated();
      if (!authed) {
        return NextResponse.json(
          { error: 'Administrator authentication required for product images.' },
          { status: 401 }
        );
      }
    }

    const maxBytes = folder === 'products' ? MAX_PRODUCT_BYTES : MAX_CUSTOMER_BYTES;
    const validation = validateUploadMetadata(
      body.fileName || '',
      body.mimeType || '',
      Number(body.sizeBytes || 0),
      maxBytes
    );
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { sessionHash, rawToSet } =
      folder === 'products'
        ? { sessionHash: null, rawToSet: null }
        : ensureUploadSession(req);

    const slot = await createSignedUploadSlot(
      body.fileName || `upload${validation.ext}`,
      validation.mime,
      Number(body.sizeBytes),
      folder,
      sessionHash
    );

    const res = NextResponse.json(
      {
        success: true,
        ...slot,
      },
      { status: 201 }
    );
    attachUploadSessionCookie(res, rawToSet);
    return res;
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/uploads/sign] config error:', err.message);
      return NextResponse.json(
        {
          error:
            'Storage backend is not configured in this environment. Contact the site administrator.',
          code: err.code,
        },
        { status: 503 }
      );
    }
    console.error('[api/uploads/sign] error:', err);
    return NextResponse.json(
      { error: 'Could not initialize secure file upload.' },
      { status: 500 }
    );
  }
}

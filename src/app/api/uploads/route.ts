import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { checkRateLimit } from '@/lib/rateLimit';
import { uploadPrivateFile, uploadProductImage } from '@/lib/storage';
import {
  attachUploadSessionCookie,
  ensureUploadSession,
} from '@/lib/uploadSession';
import {
  detectImageMimeType,
  UploadFolder,
  validateUploadMetadata,
} from '@/lib/validation';

const MAX_CUSTOMER_BYTES = 4 * 1024 * 1024;
const MAX_PRODUCT_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(req, 'uploads', 25, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many uploads. Retry in ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const folderRaw = formData.get('folder');
    const folder: UploadFolder =
      folderRaw === 'logos'
        ? 'logos'
        : folderRaw === 'references'
        ? 'references'
        : folderRaw === 'products'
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

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }

    const maxBytes = folder === 'products' ? MAX_PRODUCT_BYTES : MAX_CUSTOMER_BYTES;
    const metaCheck = validateUploadMetadata(
      file.name,
      file.type,
      file.size,
      maxBytes
    );
    if (!metaCheck.ok) {
      return NextResponse.json({ error: metaCheck.error }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const verifiedMime = detectImageMimeType(buffer);
    if (!verifiedMime) {
      return NextResponse.json(
        {
          error:
            'File content does not match a valid JPG, PNG, or WEBP image signature.',
        },
        { status: 400 }
      );
    }

    if (verifiedMime !== metaCheck.mime) {
      return NextResponse.json(
        {
          error: `File content (${verifiedMime}) does not match extension (${metaCheck.ext}).`,
        },
        { status: 400 }
      );
    }

    if (folder === 'products') {
      const { storagePath, publicUrl } = await uploadProductImage(
        buffer,
        file.name,
        verifiedMime
      );
      return NextResponse.json(
        {
          success: true,
          bucket: 'product-images',
          storagePath,
          publicUrl,
          name: file.name,
          size: file.size,
        },
        { status: 201 }
      );
    }

    const { sessionHash, rawToSet } = ensureUploadSession(req);
    const { storagePath } = await uploadPrivateFile(
      buffer,
      file.name,
      verifiedMime,
      folder,
      sessionHash
    );

    const res = NextResponse.json(
      {
        success: true,
        bucket: 'customer-uploads',
        storagePath,
        name: file.name,
        size: file.size,
      },
      { status: 201 }
    );
    attachUploadSessionCookie(res, rawToSet);
    return res;
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error('[api/uploads] configuration error:', err.message);
      return NextResponse.json(
        {
          error:
            'Storage backend is not configured in this environment. Contact the site administrator.',
          code: err.code,
        },
        { status: 503 }
      );
    }
    console.error('[api/uploads] upload failed:', err);
    return NextResponse.json(
      { error: 'Failed to store uploaded image.' },
      { status: 500 }
    );
  }
}

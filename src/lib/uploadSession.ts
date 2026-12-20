import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const UPLOAD_SESSION_COOKIE = 'ww_upload_sid';

export function hashUploadSessionId(rawSessionId: string): string {
  return crypto
    .createHash('sha256')
    .update(`ww-upload-sid:${rawSessionId.trim()}`)
    .digest('hex');
}

export function getUploadSessionHash(req: NextRequest): string | null {
  const raw = req.cookies.get(UPLOAD_SESSION_COOKIE)?.value?.trim();
  if (!raw || raw.length < 24) return null;
  return hashUploadSessionId(raw);
}

/**
 * Ensures the caller has a cryptographically secure HttpOnly upload session cookie.
 * Returns both the hashed ID (for DB storage) and a helper to attach the cookie to a response.
 */
export function ensureUploadSession(req: NextRequest): {
  sessionHash: string;
  rawToSet: string | null;
} {
  const existing = req.cookies.get(UPLOAD_SESSION_COOKIE)?.value?.trim();
  if (existing && existing.length >= 24) {
    return {
      sessionHash: hashUploadSessionId(existing),
      rawToSet: null,
    };
  }
  const fresh = crypto.randomBytes(24).toString('hex');
  return {
    sessionHash: hashUploadSessionId(fresh),
    rawToSet: fresh,
  };
}

export function attachUploadSessionCookie(
  res: NextResponse,
  rawSessionId: string | null
): void {
  if (!rawSessionId) return;
  res.cookies.set(UPLOAD_SESSION_COOKIE, rawSessionId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

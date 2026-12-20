export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Inspects file magic bytes instead of trusting client-supplied Content-Type headers.
 */
export function detectImageMimeType(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" ???? "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return 'image/webp';
  }

  return null;
}

const SAFE_STORAGE_PATH_RE = /^(materials|logos|products)\/[a-zA-Z0-9._-]+$/;

/**
 * Strictly validates storage paths to block path traversal, absolute paths, and unexpected folders.
 */
export function isSafeStoragePath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.includes('..') || value.startsWith('/')) return false;
  return SAFE_STORAGE_PATH_RE.test(value);
}

/**
 * Validates optional price input as a finite non-negative number (or null).
 */
export function parseNonNegativePrice(
  value: unknown
): { ok: true; value: number | null } | { ok: false } {
  if (value === null || value === '') return { ok: true, value: null };
  if (value === undefined) return { ok: true, value: null };
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 10_000_000) {
    return { ok: false };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

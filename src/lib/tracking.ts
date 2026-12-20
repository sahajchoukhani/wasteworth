import crypto from 'crypto';

/**
 * Generates a high-entropy, human-copyable tracking token (24 hex chars = 96 bits)
 * that is returned ONCE to the customer on submission and stored only as a SHA-256 hash.
 */
export function generateTrackingToken(): string {
  return crypto.randomBytes(12).toString('hex').toUpperCase();
}

export function hashTrackingToken(token: string): string {
  return crypto
    .createHash('sha256')
    .update(token.trim().toUpperCase())
    .digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

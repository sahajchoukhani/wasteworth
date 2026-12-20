import { NextRequest } from 'next/server';
import { getSupabaseAdmin } from './supabase/server';

interface RateEntry {
  count: number;
  resetAt: number;
}

const BUCKET_MAP = new Map<string, RateEntry>();

function getClientIp(req: NextRequest): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = req.headers.get('x-forwarded-for') || '';
  return forwarded.split(',')[0]?.trim() || 'local';
}

export function checkRateLimitByKey(
  key: string,
  maxRequests = 15,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = BUCKET_MAP.get(key);
  if (!existing || existing.resetAt <= now) {
    BUCKET_MAP.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function checkRateLimit(
  req: NextRequest,
  keyPrefix: string,
  maxRequests = 15,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const ip = getClientIp(req);
  return checkRateLimitByKey(`${keyPrefix}:${ip}`, maxRequests, windowMs);
}

/**
 * Distributed rate limiter backed by Supabase PostgreSQL RPC (`check_and_increment_rate_limit`).
 * Safe across Vercel serverless instances when migration 005 is applied.
 * Falls back to in-memory per-instance limiting if the RPC is unavailable.
 */
export async function checkRateLimitDistributed(
  req: NextRequest,
  keyPrefix: string,
  maxRequests = 15,
  windowMs = 60_000,
  subjectKey?: string
): Promise<{ allowed: boolean; retryAfterSec: number; distributed: boolean }> {
  const ip = getClientIp(req);
  const bucketKey = subjectKey
    ? `${keyPrefix}:subject:${subjectKey}`
    : `${keyPrefix}:ip:${ip}`;
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { data, error } = await sb.rpc('check_and_increment_rate_limit', {
        p_bucket_key: bucketKey,
        p_max_requests: maxRequests,
        p_window_seconds: windowSeconds,
      });
      if (!error && Array.isArray(data) && data[0]) {
        const row = data[0] as {
          allowed: boolean;
          retry_after_sec: number;
        };
        return {
          allowed: Boolean(row.allowed),
          retryAfterSec: Number(row.retry_after_sec || 0),
          distributed: true,
        };
      }
    } catch {
      // Graceful fallback to in-memory limiter if migration 005 is not yet applied
    }
  }

  const local = checkRateLimitByKey(bucketKey, maxRequests, windowMs);
  return { ...local, distributed: false };
}

export function sanitizeText(value: unknown, maxLength = 500): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

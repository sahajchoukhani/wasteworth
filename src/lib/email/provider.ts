import { EmailMessage, EmailProvider, SendEmailResult } from './types';
import { sanitizeHeader } from './templates';

function getAllowlist(): string[] {
  const raw = process.env.EMAIL_TEST_ALLOWLIST?.trim() || '';
  if (!raw) return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isSandboxMode(): boolean {
  const explicit = process.env.EMAIL_SANDBOX_MODE?.trim().toLowerCase();
  if (explicit === 'true' || explicit === '1') return true;
  if (explicit === 'false' || explicit === '0') return false;
  return process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'preview';
}

export class ResendEmailProvider implements EmailProvider {
  name = 'resend';

  async send(message: EmailMessage): Promise<SendEmailResult> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() || 'WasteWorth Studio <onboarding@resend.dev>';

    // Never fabricate delivery success when provider credentials are missing
    if (!apiKey) {
      return {
        status: 'SKIPPED',
        provider: this.name,
        reason: 'Email provider not configured (RESEND_API_KEY missing).',
      };
    }

    const toNormalized = message.to.trim().toLowerCase();
    if (isSandboxMode()) {
      const allowlist = getAllowlist();
      if (!allowlist.includes(toNormalized)) {
        return {
          status: 'SKIPPED',
          provider: this.name,
          reason:
            allowlist.length === 0
              ? 'Sandbox mode active: recipient skipped (EMAIL_TEST_ALLOWLIST not set).'
              : 'Sandbox mode active: recipient is not in EMAIL_TEST_ALLOWLIST.',
        };
      }
    }

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      };
      if (message.idempotencyKey) {
        headers['Idempotency-Key'] = sanitizeHeader(message.idempotencyKey, 120);
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from: sanitizeHeader(fromEmail, 160),
          to: [sanitizeHeader(message.to, 160)],
          subject: sanitizeHeader(message.subject, 160),
          html: message.html,
          text: message.text,
        }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };

      if (!res.ok) {
        return {
          status: 'FAILED',
          provider: this.name,
          reason: sanitizeHeader(body.message || `Provider returned HTTP ${res.status}`, 240),
        };
      }

      return {
        status: 'SENT',
        provider: this.name,
        messageId: body.id || undefined,
      };
    } catch (err) {
      return {
        status: 'FAILED',
        provider: this.name,
        reason: sanitizeHeader(
          err instanceof Error ? err.message : 'Network error calling email provider.',
          240
        ),
      };
    }
  }
}

let activeProvider: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (!activeProvider) {
    activeProvider = new ResendEmailProvider();
  }
  return activeProvider;
}

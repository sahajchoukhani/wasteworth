import { getSupabaseAdmin } from '@/lib/supabase/server';
import { getEmailProvider } from './provider';
import { renderWasteWorthEmail, sanitizeHeader } from './templates';
import { EmailEventType } from './types';

export async function createAdminNotification(entry: {
  kind:
    | 'new_request'
    | 'new_decor_enquiry'
    | 'quotation_accepted'
    | 'quotation_declined'
    | 'email_failed'
    | 'follow_up';
  title: string;
  message: string;
  entityType: 'request' | 'decor_enquiry' | 'quotation' | 'notification';
  entityId: string;
  entityRef?: string;
}): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    const { error } = await sb.from('admin_notifications').insert({
      kind: entry.kind,
      title: sanitizeHeader(entry.title, 120),
      message: sanitizeHeader(entry.message, 400),
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      entity_ref: entry.entityRef || '',
    });
    if (error && !error.message.includes('admin_notifications')) {
      console.warn('[notifications] admin insert skipped:', error.message);
    }
  } catch {
    // Non-fatal if migration 007 not yet applied
  }
}

export async function enqueueNotification(input: {
  idempotencyKey: string;
  eventType: EmailEventType;
  recipientEmail: string;
  entityType: 'request' | 'decor_enquiry' | 'quotation' | 'admin';
  entityId: string;
  entityRef?: string;
  templateData: {
    customerName?: string;
    statusLabel?: string;
    quotedTotalInr?: number | null;
    validUntil?: string | null;
    customerNote?: string;
    trackUrl?: string;
  };
}): Promise<{ id: string | null; queued: boolean }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { id: null, queued: false };

  const rendered = renderWasteWorthEmail({
    eventType: input.eventType,
    referenceNumber: input.entityRef || input.entityId,
    ...input.templateData,
  });

  try {
    const { data, error } = await sb
      .from('notification_outbox')
      .insert({
        idempotency_key: input.idempotencyKey,
        event_type: input.eventType,
        recipient_email: input.recipientEmail.trim().toLowerCase(),
        subject: rendered.subject,
        entity_type: input.entityType,
        entity_id: input.entityId,
        entity_ref: input.entityRef || '',
        template_data: input.templateData,
        status: 'QUEUED',
        provider: getEmailProvider().name,
      })
      .select('id')
      .maybeSingle();

    if (error) {
      // Unique constraint violation on idempotency_key means already queued
      if (error.code === '23505') return { id: null, queued: false };
      if (!error.message.includes('notification_outbox')) {
        console.warn('[outbox] enqueue skipped:', error.message);
      }
      return { id: null, queued: false };
    }

    return { id: data?.id ? String(data.id) : null, queued: true };
  } catch {
    return { id: null, queued: false };
  }
}

export async function processOutboxQueue(limit = 20): Promise<{
  processed: number;
  sent: number;
  skipped: number;
  failed: number;
}> {
  const sb = getSupabaseAdmin();
  if (!sb) return { processed: 0, sent: 0, skipped: 0, failed: 0 };

  const nowIso = new Date().toISOString();
  const { data: items, error } = await sb
    .from('notification_outbox')
    .select('*')
    .in('status', ['QUEUED', 'FAILED'])
    .lte('next_retry_at', nowIso)
    .order('created_at', { ascending: true })
    .limit(Math.min(50, Math.max(1, limit)));

  if (error || !items || items.length === 0) {
    return { processed: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const provider = getEmailProvider();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of items) {
    const attempts = Number(row.attempts || 0);
    const maxAttempts = Number(row.max_attempts || 5);
    if (attempts >= maxAttempts) continue;

    const templateData = (row.template_data || {}) as {
      customerName?: string;
      statusLabel?: string;
      quotedTotalInr?: number | null;
      validUntil?: string | null;
      customerNote?: string;
      trackUrl?: string;
    };

    const rendered = renderWasteWorthEmail({
      eventType: row.event_type as EmailEventType,
      referenceNumber: String(row.entity_ref || row.entity_id),
      ...templateData,
    });

    const result = await provider.send({
      to: String(row.recipient_email),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: String(row.idempotency_key),
    });

    const nextAttempts = attempts + 1;
    if (result.status === 'SENT') {
      sent += 1;
      await sb
        .from('notification_outbox')
        .update({
          status: 'SENT',
          attempts: nextAttempts,
          provider: result.provider,
          provider_message_id: result.messageId || null,
          last_error: '',
          sent_at: new Date().toISOString(),
        })
        .eq('id', row.id);
    } else if (result.status === 'SKIPPED') {
      skipped += 1;
      await sb
        .from('notification_outbox')
        .update({
          status: 'SKIPPED',
          attempts: nextAttempts,
          provider: result.provider,
          last_error: result.reason || 'Skipped',
        })
        .eq('id', row.id);
    } else {
      failed += 1;
      const backoffSec = Math.min(3600, 60 * Math.pow(2, nextAttempts));
      const nextRetryAt = new Date(Date.now() + backoffSec * 1000).toISOString();
      await sb
        .from('notification_outbox')
        .update({
          status: 'FAILED',
          attempts: nextAttempts,
          provider: result.provider,
          last_error: result.reason || 'Send failed',
          next_retry_at: nextRetryAt,
        })
        .eq('id', row.id);

      await createAdminNotification({
        kind: 'email_failed',
        title: 'Transactional email failed',
        message: `${row.event_type} for ${row.entity_ref || row.entity_id} failed: ${result.reason || 'unknown error'}`,
        entityType: 'notification',
        entityId: String(row.id),
        entityRef: String(row.entity_ref || ''),
      });
    }
  }

  return { processed: sent + skipped + failed, sent, skipped, failed };
}

import { getSupabaseAdmin } from './supabase/server';

const SENSITIVE_KEY_RE = /(password|passcode|token|secret|authorization|cookie|key)/i;

function sanitizeMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    clean[k] = v;
  }
  return clean;
}

export async function recordAdminAuditLog(entry: {
  actorUserId?: string | null;
  actorEmail: string;
  action: string;
  entityType:
    | 'request'
    | 'decor_enquiry'
    | 'quotation'
    | 'product'
    | 'customer'
    | 'upload'
    | 'system';
  entityId: string;
  entityRef?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;

  try {
    const { error } = await sb.from('admin_audit_logs').insert({
      actor_user_id: entry.actorUserId || null,
      actor_email: entry.actorEmail || 'admin',
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      entity_ref: entry.entityRef || '',
      metadata: sanitizeMetadata(entry.metadata || {}),
    });
    if (error) {
      // Non-fatal if migration 006 has not been applied yet
      console.warn('[audit] insert skipped:', error.message);
    }
  } catch (err) {
    console.warn('[audit] unexpected error:', err);
  }
}

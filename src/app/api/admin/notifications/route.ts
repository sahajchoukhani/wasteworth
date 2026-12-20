import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import { processOutboxQueue } from '@/lib/email/outbox';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export async function GET() {
  const admin = await getAuthenticatedAdminIdentity();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        { error: 'Supabase backend is not configured.' },
        { status: 503 }
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const in7Days = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

    const [notifRes, outboxRes, expiringRes] = await Promise.all([
      sb
        .from('admin_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40),
      sb
        .from('notification_outbox')
        .select('id, event_type, recipient_email, subject, entity_ref, status, attempts, last_error, sent_at, created_at')
        .order('created_at', { ascending: false })
        .limit(40),
      sb
        .from('quotations')
        .select('id, request_id, decor_enquiry_id, final_total_paise, valid_until, status')
        .eq('status', 'ACTIVE')
        .gte('valid_until', today)
        .lte('valid_until', in7Days)
        .order('valid_until', { ascending: true })
        .limit(20),
    ]);

    const migrationRequired =
      notifRes.error?.code === '42P01' || outboxRes.error?.code === '42P01';

    return NextResponse.json({
      migrationRequired,
      message: migrationRequired
        ? 'Apply supabase/migrations/007_automation_outbox_and_upload_sessions.sql to enable the notification centre and email outbox.'
        : undefined,
      notifications: notifRes.error ? [] : notifRes.data || [],
      outbox: outboxRes.error ? [] : outboxRes.data || [],
      expiringQuotations: expiringRes.error ? [] : expiringRes.data || [],
    });
  } catch (err) {
    console.error('[api/admin/notifications GET] error:', err);
    return NextResponse.json(
      { error: 'Failed to load notifications.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await getAuthenticatedAdminIdentity();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        { error: 'Supabase backend is not configured.' },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      action: 'mark_read' | 'retry_outbox';
      id: string;
    };

    if (!body.id) {
      return NextResponse.json({ error: 'Missing notification ID.' }, { status: 400 });
    }

    if (body.action === 'mark_read') {
      await sb
        .from('admin_notifications')
        .update({ is_read: true })
        .eq('id', body.id);
      return NextResponse.json({ success: true });
    }

    if (body.action === 'retry_outbox') {
      await sb
        .from('notification_outbox')
        .update({
          status: 'QUEUED',
          next_retry_at: new Date().toISOString(),
        })
        .eq('id', body.id)
        .in('status', ['FAILED', 'SKIPPED']);

      const result = await processOutboxQueue(10);
      await recordAdminAuditLog({
        actorUserId: admin.userId,
        actorEmail: admin.email,
        action: 'notification.retry_triggered',
        entityType: 'system',
        entityId: body.id,
        metadata: result,
      });
      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[api/admin/notifications PATCH] error:', err);
    return NextResponse.json(
      { error: 'Failed to update notification.' },
      { status: 500 }
    );
  }
}

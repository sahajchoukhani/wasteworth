import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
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

    const entityType = req.nextUrl.searchParams.get('entityType') || '';
    const limitParam = Number(req.nextUrl.searchParams.get('limit') || 50);
    const limit = Number.isFinite(limitParam)
      ? Math.min(200, Math.max(1, limitParam))
      : 50;

    let query = sb
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (
      entityType &&
      ['request', 'decor_enquiry', 'quotation', 'product', 'customer', 'upload', 'system'].includes(
        entityType
      )
    ) {
      query = query.eq('entity_type', entityType);
    }

    const { data, error } = await query;
    if (error) {
      if (error.code === '42P01' || error.message.includes('admin_audit_logs')) {
        return NextResponse.json({
          logs: [],
          migrationRequired: true,
          message: 'Apply migration 006_admin_quotations_and_audit.sql to enable audit logging.',
        });
      }
      throw new Error(error.message);
    }

    return NextResponse.json({
      logs: (data || []).map((row) => ({
        id: String(row.id),
        actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
        actorEmail: String(row.actor_email || 'admin'),
        action: String(row.action),
        entityType: String(row.entity_type),
        entityId: String(row.entity_id),
        entityRef: String(row.entity_ref || ''),
        metadata: (row.metadata || {}) as Record<string, unknown>,
        createdAt: String(row.created_at),
      })),
      migrationRequired: false,
    });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/admin/audit-logs GET] error:', err);
    return NextResponse.json(
      { error: 'Failed to load audit logs.' },
      { status: 500 }
    );
  }
}

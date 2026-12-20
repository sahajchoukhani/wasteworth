import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { recordAdminAuditLog } from '@/lib/adminAudit';
import { SupabaseConfigError } from '@/lib/env';
import { cleanupAbandonedUploads } from '@/lib/storage';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export async function DELETE(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization') || '';
  const isCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
  const admin = isCron ? null : await getAuthenticatedAdminIdentity();

  if (!isCron && !admin) {
    return NextResponse.json(
      { error: 'Unauthorized. Administrator or cron secret required.' },
      { status: 401 }
    );
  }

  try {
    const hoursParam = Number(req.nextUrl.searchParams.get('olderThanHours') || 24);
    const olderThanHours =
      Number.isFinite(hoursParam) && hoursParam >= 1 ? hoursParam : 24;

    const result = await cleanupAbandonedUploads(olderThanHours);

    // Opportunistically clean expired distributed rate-limit buckets if migration 006 is applied
    let expiredRateLimitsDeleted = 0;
    const sb = getSupabaseAdmin();
    if (sb) {
      try {
        const { data } = await sb.rpc('cleanup_expired_rate_limits');
        if (typeof data === 'number') expiredRateLimitsDeleted = data;
      } catch {
        // Non-fatal if migration 006 not yet applied
      }
    }

    if (admin) {
      await recordAdminAuditLog({
        actorUserId: admin.userId,
        actorEmail: admin.email,
        action: 'upload.cleanup_run',
        entityType: 'upload',
        entityId: 'abandoned-cleanup',
        metadata: {
          olderThanHours,
          deletedCount: result.deletedCount,
          skippedReferencedCount: result.skippedReferencedCount,
          expiredRateLimitsDeleted,
        },
      });
    }

    return NextResponse.json({
      success: true,
      olderThanHours,
      expiredRateLimitsDeleted,
      ...result,
    });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    console.error('[api/uploads/cleanup] error:', err);
    return NextResponse.json(
      { error: 'Cleanup failed.' },
      { status: 500 }
    );
  }
}

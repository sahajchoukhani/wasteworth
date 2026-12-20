import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { cleanupAbandonedUploads } from '@/lib/storage';

export async function DELETE(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization') || '';
  const isCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
  const isAdmin = isCron ? true : await isAdminAuthenticated();

  if (!isAdmin) {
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
    return NextResponse.json({
      success: true,
      olderThanHours,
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

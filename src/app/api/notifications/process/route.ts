import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { processOutboxQueue } from '@/lib/email/outbox';

export async function POST(req: NextRequest) {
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
    const result = await processOutboxQueue(25);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[api/notifications/process] error:', err);
    return NextResponse.json(
      { error: 'Failed to process notification outbox.' },
      { status: 500 }
    );
  }
}

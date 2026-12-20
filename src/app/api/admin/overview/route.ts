import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdminIdentity } from '@/lib/adminAuth';
import { SupabaseConfigError } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { RequestStatus } from '@/types/wasteworth';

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

    const daysParam = req.nextUrl.searchParams.get('days') || '30';
    let sinceIso: string | null = null;
    if (daysParam === '7' || daysParam === '30' || daysParam === '90') {
      const days = Number(daysParam);
      sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();
    }

    let reqQuery = sb
      .from('customization_requests')
      .select('id, reference_number, customer_name, product_category, status, created_at, updated_at')
      .order('created_at', { ascending: false });
    let decorQuery = sb
      .from('decor_enquiries')
      .select('id, reference_number, organization_name, product_type, status, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (sinceIso) {
      reqQuery = reqQuery.gte('created_at', sinceIso);
      decorQuery = decorQuery.gte('created_at', sinceIso);
    }

    const [reqRes, decorRes] = await Promise.all([reqQuery, decorQuery]);
    if (reqRes.error) throw new Error(reqRes.error.message);
    if (decorRes.error) throw new Error(decorRes.error.message);

    const requests = reqRes.data || [];
    const decorEnquiries = decorRes.data || [];

    const byStatus: Record<RequestStatus, number> = {
      NEW: 0,
      UNDER_REVIEW: 0,
      QUOTED: 0,
      ACCEPTED: 0,
      IN_PRODUCTION: 0,
      COMPLETED: 0,
      REJECTED: 0,
      CANCELLED: 0,
    };

    const categoryMap = new Map<string, number>();
    const dayMap = new Map<string, number>();

    for (const r of requests) {
      const s = r.status as RequestStatus;
      if (s in byStatus) byStatus[s] += 1;
      const cat = String(r.product_category || 'Other');
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
      const dayKey = String(r.created_at).slice(0, 10);
      dayMap.set(dayKey, (dayMap.get(dayKey) || 0) + 1);
    }

    const topCategories = Array.from(categoryMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const trend = Array.from(dayMap.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    const recentActivity = [
      ...requests.slice(0, 6).map((r) => ({
        id: `req-${r.id}`,
        kind: 'request' as const,
        referenceNumber: String(r.reference_number),
        label: String(r.customer_name),
        detail: String(r.product_category),
        status: r.status as RequestStatus,
        timestamp: String(r.updated_at || r.created_at),
      })),
      ...decorEnquiries.slice(0, 6).map((d) => ({
        id: `dec-${d.id}`,
        kind: 'decor_enquiry' as const,
        referenceNumber: String(d.reference_number),
        label: String(d.organization_name),
        detail: String(d.product_type),
        status: d.status as RequestStatus,
        timestamp: String(d.updated_at || d.created_at),
      })),
    ]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 8);

    return NextResponse.json({
      range: daysParam,
      metrics: {
        totalRequests: requests.length,
        newAndPending: byStatus.NEW + byStatus.UNDER_REVIEW,
        quoted: byStatus.QUOTED,
        accepted: byStatus.ACCEPTED,
        inProduction: byStatus.IN_PRODUCTION,
        completed: byStatus.COMPLETED,
        cancelledAndRejected: byStatus.CANCELLED + byStatus.REJECTED,
        decorEnquiries: decorEnquiries.length,
      },
      byStatus,
      topCategories,
      trend,
      recentActivity,
    });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('[api/admin/overview] error:', err);
    return NextResponse.json(
      { error: 'Failed to load dashboard overview metrics.' },
      { status: 500 }
    );
  }
}

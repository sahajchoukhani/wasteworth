'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  Layers,
  Package,
  RefreshCw,
} from 'lucide-react';
import { ORDER_STATUS_LABELS, RequestStatus } from '@/types/wasteworth';

interface OverviewPayload {
  range: string;
  metrics: {
    totalRequests: number;
    newAndPending: number;
    quoted: number;
    accepted: number;
    inProduction: number;
    completed: number;
    cancelledAndRejected: number;
    decorEnquiries: number;
  };
  topCategories: Array<{ category: string; count: number }>;
  trend: Array<{ date: string; count: number }>;
  recentActivity: Array<{
    id: string;
    kind: 'request' | 'decor_enquiry';
    referenceNumber: string;
    label: string;
    detail: string;
    status: RequestStatus;
    timestamp: string;
  }>;
}

export function OverviewPanel({
  onJumpTab,
}: {
  onJumpTab: (tab: 'requests' | 'decor') => void;
}) {
  const [range, setRange] = useState<'7' | '30' | '90' | 'all'>('30');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<OverviewPayload | null>(null);

  const load = async (days: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/overview?days=${days}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load overview.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => {
      void load(range);
    }, 0);
    return () => clearTimeout(id);
  }, [range]);

  const m = data?.metrics;
  const maxTrend = Math.max(1, ...(data?.trend.map((t) => t.count) || [1]));
  const maxCat = Math.max(1, ...(data?.topCategories.map((c) => c.count) || [1]));

  const cards = [
    { label: 'Total Requests', value: m?.totalRequests ?? 0, icon: Package },
    { label: 'New / Pending', value: m?.newAndPending ?? 0, icon: Clock },
    { label: 'Quoted', value: m?.quoted ?? 0, icon: BarChart3 },
    { label: 'Accepted', value: m?.accepted ?? 0, icon: CheckCircle2 },
    { label: 'In Production', value: m?.inProduction ?? 0, icon: Layers },
    { label: 'Completed', value: m?.completed ?? 0, icon: CheckCircle2 },
    { label: 'Cancelled / Rejected', value: m?.cancelledAndRejected ?? 0, icon: AlertCircle },
    { label: 'B2B Décor Enquiries', value: m?.decorEnquiries ?? 0, icon: Briefcase },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-gold-dark">
            Live Studio Snapshot
          </p>
          <h2 className="font-serif text-3xl text-teal-abyss">Dashboard Overview</h2>
        </div>

        <div className="flex items-center gap-2">
          {(['7', '30', '90', 'all'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 border font-mono text-[10px] uppercase tracking-[0.16em] transition-colors ${
                range === r
                  ? 'bg-teal-deep text-ivory border-teal-deep'
                  : 'bg-cream text-teal-deep border-teal-deep/20 hover:border-gold'
              }`}
            >
              {r === 'all' ? 'All Time' : `${r}D`}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void load(range)}
            className="p-2 border border-teal-deep/20 bg-cream text-teal-deep hover:border-gold"
            aria-label="Refresh overview"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-red-700/30 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="border border-teal-deep/15 bg-cream p-4 sm:p-5 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between text-gold-dark">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate">
                  {c.label}
                </span>
                <Icon className="w-4 h-4 opacity-80" />
              </div>
              {loading ? (
                <div className="h-9 w-16 bg-travertine animate-pulse" />
              ) : (
                <p className="font-serif text-4xl text-teal-abyss leading-none">
                  {c.value}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-teal-deep/15 bg-cream p-5 space-y-4">
          <h3 className="font-serif text-xl text-teal-abyss">Request Trend</h3>
          {loading ? (
            <div className="h-36 bg-travertine/60 animate-pulse" />
          ) : !data?.trend.length ? (
            <p className="text-xs text-slate py-8 text-center">
              No customization requests recorded in this date range yet.
            </p>
          ) : (
            <div className="flex items-end gap-2 h-36 pt-2">
              {data.trend.map((pt) => {
                const hPct = Math.max(8, Math.round((pt.count / maxTrend) * 100));
                return (
                  <div
                    key={pt.date}
                    className="flex-1 flex flex-col items-center justify-end gap-1 h-full"
                    title={`${pt.date}: ${pt.count}`}
                  >
                    <span className="font-mono text-[9px] text-teal-deep">
                      {pt.count}
                    </span>
                    <div
                      className="w-full bg-teal-deep hover:bg-gold transition-colors"
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="font-mono text-[8px] text-slate truncate w-full text-center">
                      {pt.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border border-teal-deep/15 bg-cream p-5 space-y-4">
          <h3 className="font-serif text-xl text-teal-abyss">
            Most Requested Categories
          </h3>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-6 bg-travertine/60 animate-pulse" />
              ))}
            </div>
          ) : !data?.topCategories.length ? (
            <p className="text-xs text-slate py-8 text-center">
              No category activity recorded in this date range yet.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.topCategories.map((c) => (
                <li key={c.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-teal-abyss font-medium">{c.category}</span>
                    <span className="font-mono text-gold-dark">{c.count}</span>
                  </div>
                  <div className="h-2 bg-travertine overflow-hidden">
                    <div
                      className="h-full bg-teal-deep"
                      style={{ width: `${Math.round((c.count / maxCat) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="border border-teal-deep/15 bg-cream p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-xl text-teal-abyss">Recent Activity</h3>
          <button
            type="button"
            onClick={() => onJumpTab('requests')}
            className="font-mono text-[10px] uppercase tracking-[0.16em] text-gold-dark hover:text-teal-deep"
          >
            View All Requests →
          </button>
        </div>
        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-travertine/60 animate-pulse" />
            ))}
          </div>
        ) : !data?.recentActivity.length ? (
          <p className="text-xs text-slate py-6 text-center">
            Database is currently empty — new customer and B2B submissions will appear here.
          </p>
        ) : (
          <div className="divide-y divide-teal-deep/10">
            {data.recentActivity.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      onJumpTab(item.kind === 'decor_enquiry' ? 'decor' : 'requests')
                    }
                    className="font-mono text-gold-dark hover:underline"
                  >
                    {item.referenceNumber}
                  </button>
                  <span className="mx-2 text-slate">·</span>
                  <span className="text-teal-abyss font-medium">{item.label}</span>
                  <span className="mx-2 text-slate">·</span>
                  <span className="text-slate">{item.detail}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 border border-teal-deep/20 font-mono text-[9px] uppercase tracking-[0.14em] text-teal-deep">
                    {ORDER_STATUS_LABELS[item.status] || item.status}
                  </span>
                  <span className="font-mono text-[10px] text-slate">
                    {new Date(item.timestamp).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Bell, Check, Mail, RefreshCw } from 'lucide-react';
import { formatInrFromPaise } from '@/lib/money';

interface AdminNotif {
  id: string;
  kind: string;
  title: string;
  message: string;
  entity_ref: string;
  is_read: boolean;
  created_at: string;
}

interface OutboxRow {
  id: string;
  event_type: string;
  recipient_email: string;
  subject: string;
  entity_ref: string;
  status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'SKIPPED';
  attempts: number;
  last_error: string;
  sent_at: string | null;
  created_at: string;
}

interface ExpiringQuote {
  id: string;
  final_total_paise: number;
  valid_until: string;
}

export function NotificationsPanel() {
  const [notifications, setNotifications] = useState<AdminNotif[]>([]);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const [expiring, setExpiring] = useState<ExpiringQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationHint, setMigrationHint] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    setMigrationHint(null);
    try {
      const res = await fetch('/api/admin/notifications');
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load notifications.');
      setNotifications(json.notifications || []);
      setOutbox(json.outbox || []);
      setExpiring(json.expiringQuotations || []);
      if (json.migrationRequired) setMigrationHint(json.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const act = async (action: 'mark_read' | 'retry_outbox', id: string) => {
    setBusyId(id);
    try {
      await fetch('/api/admin/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id }),
      });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-gold-dark">
            Business Automation &amp; Email Outbox
          </p>
          <h2 className="font-serif text-3xl text-teal-abyss">
            Notification Centre
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-2 border border-teal-deep/20 bg-cream text-teal-deep font-mono text-[10px] uppercase tracking-[0.16em] hover:border-gold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {migrationHint && (
        <div className="border border-gold bg-gold/15 px-4 py-3 text-xs text-teal-abyss">
          {migrationHint}
        </div>
      )}

      {error && (
        <div className="border border-red-700/30 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {expiring.length > 0 && (
        <div className="border border-gold/50 bg-gold/10 p-4 space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark">
            Expiring Quotations (Next 7 Days)
          </p>
          <ul className="text-xs space-y-1">
            {expiring.map((q) => (
              <li key={q.id}>
                Quote <strong>{formatInrFromPaise(q.final_total_paise)}</strong> — valid until{' '}
                <span className="font-mono">{q.valid_until}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border border-teal-deep/15 bg-cream p-5 space-y-3">
        <h3 className="font-serif text-xl text-teal-abyss flex items-center gap-2">
          <Bell className="w-4 h-4 text-gold-dark" /> Studio Alerts
        </h3>
        {notifications.length === 0 ? (
          <p className="text-xs text-slate py-6 text-center">
            No alerts recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-teal-deep/10">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  n.is_read ? 'opacity-65' : ''
                }`}
              >
                <div>
                  <p className="font-medium text-teal-abyss">{n.title}</p>
                  <p className="text-slate">{n.message}</p>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    disabled={busyId === n.id}
                    onClick={() => void act('mark_read', n.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-teal-deep/25 font-mono text-[9px] uppercase tracking-[0.14em] text-teal-deep hover:bg-teal-deep hover:text-ivory"
                  >
                    <Check className="w-3 h-3" /> Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border border-teal-deep/15 bg-cream p-5 space-y-3 overflow-x-auto">
        <h3 className="font-serif text-xl text-teal-abyss flex items-center gap-2">
          <Mail className="w-4 h-4 text-gold-dark" /> Email Delivery Outbox
        </h3>
        {outbox.length === 0 ? (
          <p className="text-xs text-slate py-6 text-center">
            No email notifications queued yet.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-teal-deep/15 font-mono text-[10px] uppercase tracking-[0.14em] text-teal-deep">
              <tr>
                <th className="py-2 pr-3">Event</th>
                <th className="py-2 pr-3">Ref</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 pr-3">Note / Error</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-teal-deep/10">
              {outbox.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-3 font-mono text-[10px]">{row.event_type}</td>
                  <td className="py-2 pr-3 font-mono text-gold-dark">{row.entity_ref}</td>
                  <td className="py-2 pr-3 font-mono text-[10px] uppercase">{row.status}</td>
                  <td className="py-2 pr-3">{row.attempts}</td>
                  <td className="py-2 pr-3 text-slate max-w-xs truncate">{row.last_error || '—'}</td>
                  <td className="py-2">
                    {(row.status === 'FAILED' || row.status === 'SKIPPED') && (
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void act('retry_outbox', row.id)}
                        className="px-2 py-1 border border-gold text-[10px] font-mono uppercase text-teal-abyss hover:bg-gold"
                      >
                        Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

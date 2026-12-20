'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, History, RefreshCw } from 'lucide-react';
import { AdminAuditLogRecord } from '@/types/wasteworth';

export function AuditLogPanel() {
  const [entityFilter, setEntityFilter] = useState('');
  const [logs, setLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationHint, setMigrationHint] = useState<string | null>(null);

  const load = async (entityType: string) => {
    setLoading(true);
    setError(null);
    setMigrationHint(null);
    try {
      const qs = entityType ? `?entityType=${encodeURIComponent(entityType)}` : '';
      const res = await fetch(`/api/admin/audit-logs${qs}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load audit logs.');
      setLogs(json.logs || []);
      if (json.migrationRequired) setMigrationHint(json.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => {
      void load(entityFilter);
    }, 0);
    return () => clearTimeout(id);
  }, [entityFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-gold-dark">
            Immutable Activity History
          </p>
          <h2 className="font-serif text-3xl text-teal-abyss">Admin Audit Log</h2>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            aria-label="Filter audit logs by entity type"
            className="border border-teal-deep/25 bg-cream px-3 py-2 text-xs font-mono uppercase"
          >
            <option value="">All Entities</option>
            <option value="request">Requests</option>
            <option value="decor_enquiry">B2B Enquiries</option>
            <option value="quotation">Quotations</option>
            <option value="product">Products</option>
            <option value="upload">Uploads</option>
          </select>
          <button
            type="button"
            onClick={() => void load(entityFilter)}
            className="p-2 border border-teal-deep/20 bg-cream text-teal-deep hover:border-gold"
            aria-label="Refresh audit logs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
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

      <div className="border border-teal-deep/15 bg-cream overflow-x-auto">
        {loading ? (
          <div className="p-6 space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-9 bg-travertine/60 animate-pulse" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate space-y-2">
            <History className="w-6 h-6 mx-auto text-gold-dark/70" />
            <p>No audit log entries recorded yet.</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-teal-deep/15 bg-travertine/40 font-mono text-[10px] uppercase tracking-[0.16em] text-teal-deep">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-teal-deep/10">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-ivory/60">
                  <td className="px-4 py-3 font-mono text-[10px] text-slate whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-teal-abyss">{log.actorEmail}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-teal-deep">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 uppercase font-mono text-[10px] text-slate">
                    {log.entityType}
                  </td>
                  <td className="px-4 py-3 font-mono text-gold-dark">
                    {log.entityRef || log.entityId.slice(0, 8)}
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

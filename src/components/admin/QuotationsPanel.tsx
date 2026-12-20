'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, FileText, RefreshCw } from 'lucide-react';
import { formatInrFromPaise } from '@/lib/money';
import { QuotationRecord } from '@/types/wasteworth';

export function QuotationsPanel() {
  const [quotes, setQuotes] = useState<QuotationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationHint, setMigrationHint] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    setMigrationHint(null);
    try {
      const res = await fetch('/api/admin/quotations');
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load quotations.');
      setQuotes(json.quotations || []);
      if (json.migrationRequired) setMigrationHint(json.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quotations.');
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-gold-dark">
            INR Pricing Ledger
          </p>
          <h2 className="font-serif text-3xl text-teal-abyss">Quotations</h2>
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

      <div className="border border-teal-deep/15 bg-cream overflow-x-auto">
        {loading ? (
          <div className="p-6 space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-9 bg-travertine/60 animate-pulse" />
            ))}
          </div>
        ) : quotes.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate space-y-2">
            <FileText className="w-6 h-6 mx-auto text-gold-dark/70" />
            <p>No quotations created yet. Prepare one from any Request or B2B Enquiry.</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-teal-deep/15 bg-travertine/40 font-mono text-[10px] uppercase tracking-[0.16em] text-teal-deep">
              <tr>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Base</th>
                <th className="px-4 py-3">Custom / Mat</th>
                <th className="px-4 py-3">Discount</th>
                <th className="px-4 py-3">Shipping</th>
                <th className="px-4 py-3">Final Total</th>
                <th className="px-4 py-3">Valid Until</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-teal-deep/10">
              {quotes.map((q) => (
                <tr key={q.id} className="hover:bg-ivory/60">
                  <td className="px-4 py-3 font-mono text-[10px] text-slate whitespace-nowrap">
                    {new Date(q.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] uppercase text-teal-deep">
                    {q.requestId ? 'Custom Request' : 'B2B Décor'}
                  </td>
                  <td className="px-4 py-3">{formatInrFromPaise(q.basePricePaise)}</td>
                  <td className="px-4 py-3">
                    {formatInrFromPaise(q.customizationFeePaise + q.materialFeePaise)}
                  </td>
                  <td className="px-4 py-3 text-red-900">
                    -{formatInrFromPaise(q.discountPaise)}
                  </td>
                  <td className="px-4 py-3">{formatInrFromPaise(q.shippingFeePaise)}</td>
                  <td className="px-4 py-3 font-semibold text-teal-abyss">
                    {formatInrFromPaise(q.finalTotalPaise)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate">
                    {q.validUntil || '—'}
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

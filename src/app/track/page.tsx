'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { WasteWorthWordmark } from '@/components/WasteWorthEmblem';
import { ORDER_STATUS_LABELS, RequestStatus } from '@/types/wasteworth';

interface TrackedOrder {
  referenceNumber: string;
  status: RequestStatus;
  statusLabel: string;
  productType: string;
  materials: string[];
  colourPreference: string;
  designStyle: string;
  pattern: string;
  size: string;
  personalText: string;
  estimatedPrice: number | null;
  finalQuotedPrice: number | null;
  assetCount: number;
  createdAt: string;
  updatedAt: string;
}

const TIMELINE_STEPS: RequestStatus[] = [
  'NEW',
  'UNDER_REVIEW',
  'QUOTED',
  'ACCEPTED',
  'IN_PRODUCTION',
  'COMPLETED',
];

function TrackOrderContent() {
  const params = useSearchParams();
  const [referenceNumber, setReferenceNumber] = useState(
    params.get('ref') || ''
  );
  const [mode, setMode] = useState<'token' | 'email'>('token');
  const [trackingToken, setTrackingToken] = useState(params.get('token') || '');
  const [email, setEmail] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackedOrder | null>(null);

  const performLookup = useCallback(
    async (refVal: string, tokenVal: string, emailVal: string) => {
      setErrorMsg(null);
      setOrder(null);
      setLoading(true);
      try {
        const res = await fetch('/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            referenceNumber: refVal.trim(),
            trackingToken: mode === 'token' ? tokenVal.trim() : undefined,
            email: mode === 'email' ? emailVal.trim() : undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Could not locate this order.');
        }
        setOrder(data.order);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to track order.'
        );
      } finally {
        setLoading(false);
      }
    },
    [mode]
  );

  useEffect(() => {
    const refParam = params.get('ref');
    const tokParam = params.get('token');
    if (refParam && tokParam) {
      const id = setTimeout(() => {
        void performLookup(refParam, tokParam, '');
      }, 0);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(referenceNumber, trackingToken, email);
  };

  const currentStepIdx = order ? TIMELINE_STEPS.indexOf(order.status) : -1;

  return (
    <div className="min-h-screen bg-ivory text-ink flex flex-col">
      <header className="border-b border-gold/25 bg-cream px-6 lg:px-10 py-4 flex items-center justify-between">
        <Link href="/" aria-label="WasteWorth Home">
          <WasteWorthWordmark />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.18em] text-teal-deep hover:text-gold-dark"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Site
        </Link>
      </header>

      <main className="flex-1 mx-auto max-w-3xl w-full px-5 sm:px-6 py-12 lg:py-16 space-y-10">
        <div className="space-y-3 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-gold-dark">
            Private Order Tracking
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl text-teal-abyss">
            Track Your Creation Request
          </h1>
          <p className="text-sm text-slate max-w-xl mx-auto leading-relaxed">
            For your privacy, an order reference number alone cannot expose
            personal details. Verify with your private tracking code or the
            email used on submission.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="border border-teal-deep/20 bg-cream p-6 sm:p-8 space-y-5"
        >
          <div>
            <label
              htmlFor="trackRef"
              className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
            >
              Order Reference Number *
            </label>
            <input
              id="trackRef"
              type="text"
              required
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value.toUpperCase())}
              placeholder="WW-2026-1234A"
              className="w-full border border-teal-deep/25 bg-ivory px-4 py-3 text-sm font-mono uppercase focus:outline-none focus:border-teal-deep"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('token')}
              className={`flex-1 py-2 border text-xs uppercase tracking-[0.16em] ${
                mode === 'token'
                  ? 'bg-teal-deep text-ivory border-teal-deep'
                  : 'bg-ivory text-teal-deep border-teal-deep/25'
              }`}
            >
              Private Tracking Code
            </button>
            <button
              type="button"
              onClick={() => setMode('email')}
              className={`flex-1 py-2 border text-xs uppercase tracking-[0.16em] ${
                mode === 'email'
                  ? 'bg-teal-deep text-ivory border-teal-deep'
                  : 'bg-ivory text-teal-deep border-teal-deep/25'
              }`}
            >
              Submission Email
            </button>
          </div>

          {mode === 'token' ? (
            <div>
              <label
                htmlFor="trackToken"
                className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
              >
                Private Tracking Code *
              </label>
              <input
                id="trackToken"
                type="text"
                required
                value={trackingToken}
                onChange={(e) => setTrackingToken(e.target.value)}
                placeholder="24-character code from your confirmation screen"
                className="w-full border border-teal-deep/25 bg-ivory px-4 py-3 text-sm font-mono focus:outline-none focus:border-teal-deep"
              />
            </div>
          ) : (
            <div>
              <label
                htmlFor="trackEmail"
                className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
              >
                Email Address Used on Submission *
              </label>
              <input
                id="trackEmail"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full border border-teal-deep/25 bg-ivory px-4 py-3 text-sm focus:outline-none focus:border-teal-deep"
              />
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 border border-red-700/30 bg-red-50 px-4 py-3 text-xs text-red-900"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 bg-teal-deep text-ivory py-3.5 text-xs uppercase tracking-[0.22em] font-semibold hover:bg-gold hover:text-teal-abyss transition-colors disabled:opacity-60"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Verifying...' : 'Track Order Status'}
          </button>

          <p className="text-[11px] text-slate flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-deep shrink-0" />
            Protected verification — contact details and uploaded files stay
            private.
          </p>
        </form>

        {order && (
          <section className="border border-gold/40 bg-cream p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gold/25 pb-4">
              <div>
                <p className="font-mono text-xs text-gold-dark">
                  {order.referenceNumber}
                </p>
                <h2 className="font-serif text-3xl text-teal-abyss">
                  {order.productType}
                </h2>
              </div>
              <span className="px-3.5 py-1.5 bg-teal-deep text-ivory font-mono text-xs uppercase tracking-[0.18em]">
                {ORDER_STATUS_LABELS[order.status] || order.statusLabel}
              </span>
            </div>

            {order.status === 'REJECTED' ? (
              <div className="border border-red-700/30 bg-red-50 p-4 text-sm text-red-900">
                This request could not be accepted as submitted. Please reach
                out to <strong>studio@wasteworth.in</strong> if you would like
                to explore alternative materials.
              </div>
            ) : (
              <ol className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                {TIMELINE_STEPS.map((st, idx) => {
                  const done = currentStepIdx >= idx;
                  const active = currentStepIdx === idx;
                  return (
                    <li
                      key={st}
                      className={`border p-3 text-center space-y-1.5 ${
                        active
                          ? 'border-teal-deep bg-teal-deep text-ivory'
                          : done
                          ? 'border-gold bg-gold/15 text-teal-abyss'
                          : 'border-teal-deep/15 bg-ivory text-slate/65'
                      }`}
                    >
                      <span className="mx-auto w-5 h-5 flex items-center justify-center font-mono text-[10px] border border-current">
                        {done ? <Check className="w-3 h-3" /> : idx + 1}
                      </span>
                      <span className="block font-mono text-[9px] uppercase tracking-[0.14em] leading-tight">
                        {ORDER_STATUS_LABELS[st]}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-t border-gold/25 pt-5">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark">
                  Materials
                </dt>
                <dd className="mt-1">{order.materials.join(', ')}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark">
                  Design &amp; Size
                </dt>
                <dd className="mt-1">
                  {order.colourPreference} · {order.designStyle} · {order.size}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark">
                  Attached Files
                </dt>
                <dd className="mt-1">{order.assetCount} file(s) on record</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark">
                  Quotation
                </dt>
                <dd className="mt-1">
                  {order.finalQuotedPrice !== null
                    ? `Final Quote: ₹${order.finalQuotedPrice}`
                    : order.estimatedPrice !== null
                    ? `Estimated Range: ₹${order.estimatedPrice} (subject to review)`
                    : 'Pending studio material review'}
                </dd>
              </div>
            </dl>
          </section>
        )}
      </main>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-ivory flex items-center justify-center font-mono text-xs uppercase tracking-[0.22em] text-teal-deep">
          Loading order tracker...
        </div>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}

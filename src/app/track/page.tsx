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
  customerUpdateNote?: string;
  quotation?: {
    id: string;
    version: number;
    status: string;
    basePriceInr: number;
    customizationFeeInr: number;
    materialFeeInr: number;
    discountInr: number;
    shippingFeeInr: number;
    finalTotalInr: number;
    currency: 'INR';
    validUntil: string | null;
    customerNotes: string;
    updatedAt: string;
  } | null;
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
  const [trackingToken, setTrackingToken] = useState(params.get('token') || '');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [declineFeedback, setDeclineFeedback] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionMsg, setDecisionMsg] = useState<string | null>(null);
  const [decisionErr, setDecisionErr] = useState<string | null>(null);

  const submitDecision = async (decision: 'ACCEPTED' | 'DECLINED') => {
    if (!order?.quotation) return;
    setDecisionBusy(true);
    setDecisionMsg(null);
    setDecisionErr(null);
    try {
      const res = await fetch('/api/track/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceNumber: order.referenceNumber,
          trackingToken: trackingToken.trim().toUpperCase(),
          quotationId: order.quotation.id,
          version: order.quotation.version,
          decision,
          feedback: decision === 'DECLINED' ? declineFeedback.trim() : '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not record decision.');
      setDecisionMsg(
        decision === 'ACCEPTED'
          ? 'Quotation accepted — no online payment has been charged. Our studio will contact you with next steps.'
          : 'Quotation declined — our studio will review your feedback and follow up.'
      );
      await performLookup(order.referenceNumber, trackingToken);
    } catch (err) {
      setDecisionErr(
        err instanceof Error ? err.message : 'Unable to submit decision.'
      );
    } finally {
      setDecisionBusy(false);
    }
  };

  const performLookup = useCallback(async (refVal: string, tokenVal: string) => {
    setErrorMsg(null);
    setOrder(null);
    setLoading(true);
    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceNumber: refVal.trim(),
          trackingToken: tokenVal.trim().toUpperCase(),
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
  }, []);

  useEffect(() => {
    const refParam = params.get('ref');
    const tokParam = params.get('token');
    if (refParam && tokParam) {
      const id = setTimeout(() => {
        void performLookup(refParam, tokParam);
      }, 0);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(referenceNumber, trackingToken);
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
            For your privacy, both your order reference number and your private
            24-character tracking code from submission are required. If you
            misplaced your code, contact WasteWorth directly.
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
              minLength={24}
              maxLength={24}
              value={trackingToken}
              onChange={(e) => setTrackingToken(e.target.value.toUpperCase())}
              placeholder="24-character code from your confirmation screen"
              className="w-full border border-teal-deep/25 bg-ivory px-4 py-3 text-sm font-mono uppercase focus:outline-none focus:border-teal-deep"
            />
          </div>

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

            {order.status === 'REJECTED' || order.status === 'CANCELLED' ? (
              <div className="border border-red-700/25 bg-red-50/70 p-4 text-sm text-red-900">
                {order.status === 'CANCELLED'
                  ? 'This request has been cancelled. Reach out to '
                  : 'Unfortunately, this submission could not proceed to production. Reach out to '}
                <strong>studio@wasteworth.in</strong> if you would like to
                reopen or submit a new creation request.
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

            {order.customerUpdateNote && (
              <div className="border border-teal-deep/20 bg-ivory p-4 text-sm text-teal-abyss">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark mb-1">
                  Studio Update
                </p>
                <p className="leading-relaxed">{order.customerUpdateNote}</p>
              </div>
            )}

            {order.quotation && (
              <div className="border border-gold/40 bg-ivory p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/25 pb-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold-dark">
                    Itemized Studio Quotation (INR)
                  </p>
                  {order.quotation.validUntil && (
                    <span className="font-mono text-[10px] text-slate">
                      Valid until {order.quotation.validUntil}
                    </span>
                  )}
                </div>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <dt className="text-slate">Base Product</dt>
                    <dd className="font-medium mt-0.5">₹{order.quotation.basePriceInr.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate">Customization</dt>
                    <dd className="font-medium mt-0.5">₹{order.quotation.customizationFeeInr.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate">Material &amp; Extra</dt>
                    <dd className="font-medium mt-0.5">₹{order.quotation.materialFeeInr.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate">Shipping</dt>
                    <dd className="font-medium mt-0.5">₹{order.quotation.shippingFeeInr.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate">Discount</dt>
                    <dd className="font-medium mt-0.5">-₹{order.quotation.discountInr.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt className="text-gold-dark font-semibold">Final Quoted Total</dt>
                    <dd className="font-serif text-xl text-teal-abyss">
                      ₹{order.quotation.finalTotalInr.toFixed(2)}
                    </dd>
                  </div>
                </dl>
                {order.quotation.customerNotes && (
                  <p className="text-xs text-slate border-t border-gold/20 pt-2">
                    {order.quotation.customerNotes}
                  </p>
                )}
                <p className="text-[11px] text-slate/80">
                  This is a quotation only — no online payment has been charged.
                </p>
                {decisionMsg && (
                  <div className="border border-emerald-700/30 bg-emerald-50 p-3 text-xs text-emerald-900">
                    {decisionMsg}
                  </div>
                )}
                {decisionErr && (
                  <div className="border border-red-700/30 bg-red-50 p-3 text-xs text-red-900">
                    {decisionErr}
                  </div>
                )}
                {order.quotation.status === 'ACTIVE' && (
                  <div className="border-t border-gold/25 pt-4 space-y-3">
                    <textarea
                      rows={2}
                      value={declineFeedback}
                      onChange={(e) => setDeclineFeedback(e.target.value)}
                      placeholder="Optional feedback if declining (e.g., budget or timing)..."
                      className="w-full border border-teal-deep/20 bg-cream px-3 py-2 text-xs focus:outline-none focus:border-teal-deep"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={decisionBusy}
                        onClick={() => void submitDecision('ACCEPTED')}
                        className="px-4 py-2 bg-teal-deep text-ivory font-mono text-[10px] uppercase tracking-[0.18em] hover:bg-gold hover:text-teal-abyss disabled:opacity-60"
                      >
                        {decisionBusy ? 'Saving...' : 'Accept Quotation'}
                      </button>
                      <button
                        type="button"
                        disabled={decisionBusy}
                        onClick={() => void submitDecision('DECLINED')}
                        className="px-4 py-2 border border-teal-deep/30 text-teal-deep font-mono text-[10px] uppercase tracking-[0.18em] hover:border-red-700 hover:text-red-900 disabled:opacity-60"
                      >
                        Decline Quotation
                      </button>
                    </div>
                  </div>
                )}
                {order.quotation.status !== 'ACTIVE' && (
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-gold-dark">
                    Quotation Status: {order.quotation.status} (v{order.quotation.version})
                  </p>
                )}
              </div>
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

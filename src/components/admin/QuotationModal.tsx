'use client';

import React, { useState } from 'react';
import { AlertCircle, X } from 'lucide-react';

export function QuotationModal({
  target,
  onClose,
  onSaved,
}: {
  target: {
    kind: 'request' | 'decor_enquiry';
    id: string;
    referenceNumber: string;
    label: string;
  };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [basePriceInr, setBasePriceInr] = useState('0');
  const [customizationFeeInr, setCustomizationFeeInr] = useState('0');
  const [materialFeeInr, setMaterialFeeInr] = useState('0');
  const [shippingFeeInr, setShippingFeeInr] = useState('0');
  const [discountInr, setDiscountInr] = useState('0');
  const [validUntil, setValidUntil] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [markQuoted, setMarkQuoted] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toPaise = (v: string) => {
    const n = Number(v || 0);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
  };

  const subtotalPaise =
    toPaise(basePriceInr) +
    toPaise(customizationFeeInr) +
    toPaise(materialFeeInr) +
    toPaise(shippingFeeInr);
  const discountPaise = toPaise(discountInr);
  const finalPaise = Math.max(0, subtotalPaise - discountPaise);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (discountPaise > subtotalPaise) {
      setError('Discount cannot exceed subtotal.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(target.kind === 'request'
            ? { requestId: target.id }
            : { decorEnquiryId: target.id }),
          basePriceInr,
          customizationFeeInr,
          materialFeeInr,
          shippingFeeInr,
          discountInr,
          validUntil: validUntil || undefined,
          customerNotes,
          internalNotes,
          markQuoted,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save quotation.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save quotation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-teal-abyss/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Prepare Quotation"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-ivory border border-gold/40 p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-4 border-b border-gold/25 pb-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold-dark">
              Prepare Quotation (INR)
            </p>
            <h3 className="font-serif text-2xl text-teal-abyss">
              {target.referenceNumber} · {target.label}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quotation dialog"
            className="p-1.5 text-slate hover:text-teal-abyss"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {[
            ['Base Product Price (₹)', basePriceInr, setBasePriceInr],
            ['Customization Fee (₹)', customizationFeeInr, setCustomizationFeeInr],
            ['Material / Additional (₹)', materialFeeInr, setMaterialFeeInr],
            ['Shipping Charges (₹)', shippingFeeInr, setShippingFeeInr],
            ['Discount (₹)', discountInr, setDiscountInr],
          ].map(([label, val, setter]) => (
            <label key={label as string} className="space-y-1 block">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-teal-deep">
                {label as string}
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={val as string}
                onChange={(e) => (setter as (s: string) => void)(e.target.value)}
                className="w-full border border-teal-deep/25 bg-cream px-3 py-2 text-sm focus:outline-none focus:border-teal-deep"
              />
            </label>
          ))}
          <label className="space-y-1 block">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-teal-deep">
              Valid Until
            </span>
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className="w-full border border-teal-deep/25 bg-cream px-3 py-2 text-sm focus:outline-none focus:border-teal-deep"
            />
          </label>
        </div>

        <div className="bg-teal-abyss text-ivory p-4 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold-light">
            Calculated Total (No Payment Charged)
          </span>
          <span className="font-serif text-3xl text-gold-light">
            ₹{(finalPaise / 100).toFixed(2)}
          </span>
        </div>

        <label className="space-y-1 block text-xs">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-teal-deep">
            Customer-Visible Quotation Notes
          </span>
          <textarea
            rows={2}
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            placeholder="Shown to the customer via private order tracking..."
            className="w-full border border-teal-deep/25 bg-cream px-3 py-2 text-sm focus:outline-none focus:border-teal-deep"
          />
        </label>

        <label className="space-y-1 block text-xs">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-teal-deep">
            Internal Studio Notes (Private)
          </span>
          <textarea
            rows={2}
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
            placeholder="Never shown to customers..."
            className="w-full border border-teal-deep/25 bg-cream px-3 py-2 text-sm focus:outline-none focus:border-teal-deep"
          />
        </label>

        <label className="flex items-center gap-2 text-xs text-teal-abyss">
          <input
            type="checkbox"
            checked={markQuoted}
            onChange={(e) => setMarkQuoted(e.target.checked)}
          />
          Automatically mark status as <strong>Quoted</strong>
        </label>

        {error && (
          <div className="flex items-center gap-2 border border-red-700/30 bg-red-50 px-3 py-2 text-xs text-red-900">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-teal-deep/25 text-xs uppercase tracking-[0.16em] text-teal-deep"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-teal-deep text-ivory text-xs uppercase tracking-[0.18em] hover:bg-gold hover:text-teal-abyss transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Quotation'}
          </button>
        </div>
      </form>
    </div>
  );
}

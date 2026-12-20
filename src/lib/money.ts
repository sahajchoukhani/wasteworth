/**
 * Safe integer-paise monetary helpers for INR quotations.
 * Avoids floating-point rounding drift during server-side quote calculation.
 */

export interface QuotationAmountsPaise {
  basePricePaise: number;
  customizationFeePaise: number;
  materialFeePaise: number;
  discountPaise: number;
  shippingFeePaise: number;
  finalTotalPaise: number;
}

export function parseInrToPaise(input: unknown): number | null {
  if (input === '' || input === null || input === undefined) return 0;
  const num = typeof input === 'string' ? Number(input.trim()) : Number(input);
  if (!Number.isFinite(num) || num < 0 || num > 100_000_000) return null;
  return Math.round(num * 100);
}

export function calculateQuotationPaise(input: {
  basePricePaise: number;
  customizationFeePaise: number;
  materialFeePaise: number;
  discountPaise: number;
  shippingFeePaise: number;
}): { ok: true; finalTotalPaise: number } | { ok: false; error: string } {
  const fields = [
    input.basePricePaise,
    input.customizationFeePaise,
    input.materialFeePaise,
    input.discountPaise,
    input.shippingFeePaise,
  ];
  if (fields.some((n) => !Number.isInteger(n) || n < 0)) {
    return { ok: false, error: 'All monetary values must be non-negative amounts.' };
  }

  const subtotal =
    input.basePricePaise +
    input.customizationFeePaise +
    input.materialFeePaise +
    input.shippingFeePaise;

  if (input.discountPaise > subtotal) {
    return { ok: false, error: 'Discount cannot exceed the quotation subtotal.' };
  }

  return { ok: true, finalTotalPaise: subtotal - input.discountPaise };
}

export function paiseToInr(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}

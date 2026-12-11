/**
 * Teklif tutar hesabı. Paraşüt ile aynı mantık: satır bazında iskonto, ardından satır bazında KDV.
 * Tüm tutarlar 2 haneye yuvarlanır (kuruş). Birim fiyat ve miktar 4 haneye kadar olabilir.
 */
export type CalcItemInput = {
  quantity: number;
  unitPrice: number;
  vatRate: number;
  discountType?: "PERCENT" | "AMOUNT" | null;
  discountValue?: number | null;
};

export type CalcItemResult = { gross: number; discount: number; net: number; vat: number };

export type CalcTotals = {
  items: CalcItemResult[];
  grossTotal: number; // iskonto öncesi, KDV hariç
  discountTotal: number;
  subtotal: number; // iskonto sonrası, KDV hariç
  vatTotal: number;
  grandTotal: number;
  vatBreakdown: { rate: number; base: number; vat: number }[];
};

/** Yarım kuruşu yukarı yuvarlar; kayan nokta hatalarını düzeltir. */
export function round2(n: number): number {
  return Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
}

export function calcItem(i: CalcItemInput): CalcItemResult {
  const gross = round2(i.quantity * i.unitPrice);
  let discount = 0;
  if (i.discountType === "PERCENT" && i.discountValue) discount = round2((gross * Math.min(Math.max(i.discountValue, 0), 100)) / 100);
  if (i.discountType === "AMOUNT" && i.discountValue) discount = round2(Math.min(Math.max(i.discountValue, 0), gross));
  const net = round2(gross - discount);
  const vat = round2((net * i.vatRate) / 100);
  return { gross, discount, net, vat };
}

export function calcTotals(items: CalcItemInput[]): CalcTotals {
  const results = items.map(calcItem);
  const sum = (f: (r: CalcItemResult) => number) => round2(results.reduce((a, r) => a + f(r), 0));
  const byRate = new Map<number, { base: number; vat: number }>();
  results.forEach((r, idx) => {
    const rate = items[idx].vatRate;
    const cur = byRate.get(rate) ?? { base: 0, vat: 0 };
    byRate.set(rate, { base: round2(cur.base + r.net), vat: round2(cur.vat + r.vat) });
  });
  const subtotal = sum((r) => r.net);
  const vatTotal = sum((r) => r.vat);
  return {
    items: results,
    grossTotal: sum((r) => r.gross),
    discountTotal: sum((r) => r.discount),
    subtotal,
    vatTotal,
    grandTotal: round2(subtotal + vatTotal),
    vatBreakdown: [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ rate, ...v })),
  };
}

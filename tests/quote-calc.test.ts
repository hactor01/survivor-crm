import { describe, expect, it } from "vitest";
import { calcItem, calcTotals, round2 } from "@/lib/quotes/calc";

describe("teklif hesabı", () => {
  it("yuvarlama", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
  it("yüzde iskonto ve KDV", () => {
    expect(calcItem({ quantity: 3, unitPrice: 1000, vatRate: 20, discountType: "PERCENT", discountValue: 10 })).toEqual({
      gross: 3000, discount: 300, net: 2700, vat: 540,
    });
  });
  it("tutar iskontosu brütü aşamaz", () => {
    expect(calcItem({ quantity: 1, unitPrice: 100, vatRate: 20, discountType: "AMOUNT", discountValue: 500 }).net).toBe(0);
  });
  it("kesirli miktar ve 4 haneli fiyat", () => {
    expect(calcItem({ quantity: 1.5, unitPrice: 33.3333, vatRate: 20 })).toMatchObject({ gross: 50, net: 50, vat: 10 });
  });
  it("toplamlar ve KDV dağılımı", () => {
    const t = calcTotals([
      { quantity: 2, unitPrice: 15000, vatRate: 20 },
      { quantity: 1, unitPrice: 1000, vatRate: 10, discountType: "PERCENT", discountValue: 50 },
      { quantity: 1, unitPrice: 200, vatRate: 20 },
    ]);
    expect(t).toMatchObject({ grossTotal: 31200, discountTotal: 500, subtotal: 30700, vatTotal: 6090, grandTotal: 36790 });
    expect(t.vatBreakdown).toEqual([{ rate: 10, base: 500, vat: 50 }, { rate: 20, base: 30200, vat: 6040 }]);
  });
});

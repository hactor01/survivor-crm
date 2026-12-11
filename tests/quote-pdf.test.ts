import { describe, expect, it } from "vitest";
import { DEFAULT_COMPANY } from "@/lib/company";
import { renderQuotePdf } from "@/lib/quotes/pdf";

describe("teklif PDF", () => {
  it("Türkçe karakterli, çok sayfalı PDF üretir", async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      description: `Ğüşıöç kalem ${i + 1} – uzun açıklama satırı`,
      quantity: "2",
      unit: "Adet",
      unitPrice: "1250.5",
      discountType: i % 3 === 0 ? "PERCENT" : null,
      discountValue: i % 3 === 0 ? "10" : null,
      vatRate: "20",
      lineNet: "2251",
    }));
    const pdf = await renderQuotePdf(
      {
        number: "TKL-2026-0001", revision: 2, title: "Şirket ağı yenileme", issueDate: "2026-12-11", validUntil: "2026-12-26",
        currency: "USD", exchangeRate: "42.1234", notes: "Ödeme: 30 gün.\nTeslim: 2 hafta.",
        customer: { title: "Örnek Lojistik A.Ş.", taxNumber: "1234567890", taxOffice: "Kozyatağı", address: "Örnek Mah.", district: "Ataşehir", city: "İstanbul", email: null, phone: null },
        items, ownerName: "Ayşe",
      },
      { ...DEFAULT_COMPANY, iban: "TR00 0000 0000 0000 0000 0000 00", bankName: "Örnek Bank", quoteFooter: "Survivor Bilişim" },
    );
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(10_000);
    const pages = (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThan(1);
  });
});

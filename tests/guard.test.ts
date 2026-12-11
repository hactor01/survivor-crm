import { describe, expect, it } from "vitest";
import { assertRequestAllowed } from "@/lib/parasut/guard";
import { ParasutGuardError } from "@/lib/parasut/errors";

describe("Paraşüt güvenlik kilidi", () => {
  it("GET her zaman serbest", () => {
    expect(() => assertRequestAllowed("GET", "contacts", { writesEnabled: false })).not.toThrow();
  });

  it("yazma kapalıyken POST/PUT/PATCH engellenir", () => {
    for (const m of ["POST", "PUT", "PATCH"]) {
      expect(() => assertRequestAllowed(m, "contacts", { writesEnabled: false })).toThrow(ParasutGuardError);
    }
  });

  it("yazma açıkken POST/PUT/PATCH serbest", () => {
    for (const m of ["POST", "PUT", "PATCH"]) {
      expect(() => assertRequestAllowed(m, "contacts/1", { writesEnabled: true })).not.toThrow();
    }
  });

  it("DELETE yazma açık olsa bile engellenir", () => {
    for (const p of ["contacts/1", "sales_invoices/5", "products/3", "sales_offers/9"]) {
      expect(() => assertRequestAllowed("DELETE", p, { writesEnabled: true })).toThrow(/silme yasak/);
    }
  });

  it("tek istisna: onaylı teklif silme yalnızca sales_offers/{id}", () => {
    const opts = { writesEnabled: true, allowSalesOfferDelete: true };
    expect(() => assertRequestAllowed("DELETE", "sales_offers/12", opts)).not.toThrow();
    expect(() => assertRequestAllowed("delete", "/sales_offers/12?x=1", opts)).not.toThrow();
    expect(() => assertRequestAllowed("DELETE", "sales_offers/12/details", opts)).toThrow();
    expect(() => assertRequestAllowed("DELETE", "sales_invoices/12", opts)).toThrow();
    expect(() => assertRequestAllowed("DELETE", "contacts/12", opts)).toThrow();
  });

  it("istisna bile yazma kapalıyken çalışmaz", () => {
    expect(() =>
      assertRequestAllowed("DELETE", "sales_offers/12", { writesEnabled: false, allowSalesOfferDelete: true }),
    ).toThrow(/yazma kapalı/);
  });
});

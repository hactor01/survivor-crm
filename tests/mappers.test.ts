import { describe, expect, it } from "vitest";
import { balancesFromContact, contactToCustomerData, customerToContactPayload, matchContactPeople } from "@/lib/parasut/mappers";

const customer = {
  type: "COMPANY" as const, title: " Örnek A.Ş. ", shortName: "", taxNumber: "1234567890", taxOffice: "Kozyatağı",
  email: "a@b.test", phone: null, address: "Adres", city: "İstanbul", district: "Ataşehir", postalCode: null,
  country: "Türkiye", isAbroad: false, parasutContactId: null,
};

describe("CRM → Paraşüt cari", () => {
  it("yeni cari gövdesi", () => {
    const p = customerToContactPayload(customer, [
      { name: "Ayşe", email: null, phone: "0532", title: "BT Müdürü", notes: null, parasutContactPersonId: null },
    ]);
    expect(p.data).not.toHaveProperty("id");
    expect(p.data.attributes).toMatchObject({ name: "Örnek A.Ş.", short_name: null, contact_type: "company", account_type: "customer", tax_number: "1234567890" });
    expect(p.data.relationships.contact_people.data[0]).toMatchObject({ type: "contact_people", attributes: { name: "Ayşe", notes: "BT Müdürü" } });
  });
  it("mevcut cari id taşır", () => {
    const p = customerToContactPayload({ ...customer, parasutContactId: "77" }, []);
    expect(p.data).toMatchObject({ id: "77", type: "contacts" });
  });
});

describe("Paraşüt → CRM", () => {
  it("cariyi müşteri alanlarına çevirir", () => {
    const d = contactToCustomerData({ id: "5", type: "contacts", attributes: { name: "Deneme", contact_type: "person", tax_number: "100 000 00146" } });
    expect(d).toMatchObject({ type: "PERSON", title: "Deneme", taxNumber: "10000000146", parasutContactId: "5" });
  });
  it("bakiyeleri okur", () => {
    expect(balancesFromContact({ trl_balance: "1500.5", usd_balance: 0 })).toMatchObject({ balanceTrl: "1500.50", balanceUsd: "0.00", balanceEur: null });
  });
  it("yetkili kişileri ad + e-posta ile eşler", () => {
    const m = matchContactPeople(
      [
        { id: "a", name: "Ayşe Deneme", email: "AYSE@x.test", parasutContactPersonId: null },
        { id: "b", name: "Mert", email: null, parasutContactPersonId: "10" },
        { id: "c", name: "Yok", email: null, parasutContactPersonId: null },
      ],
      [
        { id: "10", type: "contact_people", attributes: { name: "Mert" } },
        { id: "11", type: "contact_people", attributes: { name: "ayşe deneme", email: "ayse@x.test" } },
      ],
    );
    expect(Object.fromEntries(m)).toEqual({ a: "11" });
  });
});

import { productToData } from "@/lib/parasut/products";

describe("Paraşüt ürün → CRM", () => {
  it("alanları çevirir, boşlara varsayılan verir", () => {
    expect(productToData({ id: "9", type: "products", attributes: { name: " Switch ", vat_rate: "18", list_price: 10 } })).toMatchObject({
      parasutProductId: "9", name: "Switch", code: null, vatRate: "18.00", listPrice: "10.0000", currency: "TRL", archived: false,
    });
    expect(productToData({ id: "9", type: "products", attributes: {} }).name).toBe("Paraşüt ürünü #9");
  });
});

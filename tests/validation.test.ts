import { describe, expect, it } from "vitest";
import { isValidTckn, isValidVkn, normalizeTaxNumber } from "@/lib/validation";
import { customerInput } from "@/lib/customers/schema";

describe("VKN / TCKN", () => {
  it("geçerli ve geçersiz VKN", () => {
    expect(isValidVkn("1234567890")).toBe(true);
    expect(isValidVkn("1234567891")).toBe(false);
    expect(isValidVkn("123")).toBe(false);
  });
  it("geçerli ve geçersiz TCKN", () => {
    expect(isValidTckn("10000000146")).toBe(true);
    expect(isValidTckn("10000000147")).toBe(false);
    expect(isValidTckn("00000000146")).toBe(false);
  });
  it("boşluk ve tire temizlenir", () => {
    expect(normalizeTaxNumber("123 456-7890")).toBe("1234567890");
    expect(normalizeTaxNumber("999")).toBeNull();
  });
});

describe("müşteri formu", () => {
  const base = { type: "COMPANY", title: "Örnek A.Ş.", isAbroad: false, kvkkConsent: false };
  it("firma için 10 haneli VKN ister", () => {
    expect(customerInput.safeParse({ ...base, taxNumber: "10000000146" }).success).toBe(false);
    expect(customerInput.safeParse({ ...base, taxNumber: "1234567890" }).success).toBe(true);
  });
  it("yurt dışı müşteride vergi no doğrulanmaz", () => {
    const r = customerInput.safeParse({ ...base, isAbroad: true, taxNumber: "DE123456789" });
    expect(r.success && r.data.taxNumber).toBe("DE123456789");
  });
  it("boş alanlar null olur, e-posta doğrulanır", () => {
    const r = customerInput.parse({ ...base, email: "", phone: "" });
    expect(r.email).toBeNull();
    expect(r.phone).toBeNull();
    expect(customerInput.safeParse({ ...base, email: "yanlis" }).success).toBe(false);
  });
});

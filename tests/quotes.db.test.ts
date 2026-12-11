/** Teklif servisi (veritabanı). TEST_DATABASE_URL gerekir; Paraşüt'e istek atılmaz. */
import { beforeAll, describe, expect, it } from "vitest";
import type { CurrentUser } from "@/lib/auth/current-user";
import type { ParasutClient } from "@/lib/parasut/client";
import { ALL_PERMISSIONS } from "@/lib/auth/permissions";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("teklifler (veritabanı)", () => {
  let db: typeof import("@/lib/db").db;
  let svc: typeof import("@/lib/quotes/service");
  let offers: typeof import("@/lib/parasut/offers");
  let admin: CurrentUser;
  let sales: CurrentUser;
  let customerId: string;
  let otherCustomerId: string;
  let archivedProductId: string;
  let productId: string;

  const input = (over: Record<string, unknown> = {}) => ({
    customerId,
    title: "Sistem destek",
    issueDate: "2026-12-11",
    validUntil: "2026-12-26",
    currency: "TRL" as const,
    exchangeRate: null,
    notes: "Ödeme 30 gün",
    items: [
      { description: "Destek", quantity: 12, unit: "Ay", unitPrice: 15000, vatRate: 20, productId },
      { description: "Kurulum", quantity: 4, unit: "Saat", unitPrice: 2500, vatRate: 20, discountType: "PERCENT" as const, discountValue: 10 },
    ],
    ...over,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    svc = await import("@/lib/quotes/service");
    offers = await import("@/lib/parasut/offers");
    await db.$executeRawUnsafe(
      "TRUNCATE quote_items, quote_revisions, quotes, number_sequences, products, contact_persons, data_deletion_requests, customers, sync_errors, audit_logs, sessions, users, role_permissions, roles RESTART IDENTITY CASCADE",
    );
    const role = await db.role.create({ data: { key: "t", name: "t" } });
    const u1 = await db.user.create({ data: { name: "Yönetici", email: "y@t.test", passwordHash: "x", roleId: role.id } });
    const u2 = await db.user.create({ data: { name: "Satış", email: "s@t.test", passwordHash: "x", roleId: role.id } });
    admin = { id: u1.id, name: "Yönetici", email: "y@t.test", roleKey: "yonetici", roleName: "Yönetici", permissions: ALL_PERMISSIONS };
    sales = { id: u2.id, name: "Satış", email: "s@t.test", roleKey: "satis", roleName: "Satış", permissions: ["customers.read.own", "quotes.read.own", "quotes.write", "quotes.delete"] };
    customerId = (await db.customer.create({ data: { title: "Müşteri A", ownerId: u2.id, parasutContactId: "555", taxNumber: "1234567890" } })).id;
    otherCustomerId = (await db.customer.create({ data: { title: "Müşteri B", ownerId: u1.id } })).id;
    productId = (await db.product.create({ data: { parasutProductId: "77", name: "Destek", lastSyncedAt: new Date() } })).id;
    archivedProductId = (await db.product.create({ data: { parasutProductId: "78", name: "Eski lisans", archived: true, lastSyncedAt: new Date() } })).id;
  });

  it("numara verir, tutarları hesaplar", async () => {
    const q = await svc.createQuote(sales, input());
    expect(q.number).toMatch(/^TKL-\d{4}-0001$/);
    expect(q.subtotal.toString()).toBe("189000");
    expect(q.vatTotal.toString()).toBe("37800");
    expect(q.grandTotal.toString()).toBe("226800");
    const q2 = await svc.createQuote(admin, input({ customerId: otherCustomerId }));
    expect(q2.number).toMatch(/-0002$/);
  });

  it("eşzamanlı numaralar çakışmaz", async () => {
    const { nextNumber } = await import("@/lib/numbering");
    const nums = await Promise.all(Array.from({ length: 10 }, () => nextNumber(db, "TST")));
    expect(new Set(nums).size).toBe(10);
  });

  it("satışçı başkasının müşterisine teklif hazırlayamaz ve başkasının teklifini görmez", async () => {
    await expect(svc.createQuote(sales, input({ customerId: otherCustomerId }))).rejects.toThrow(/erişiminiz yok/);
    const list = await svc.listQuotes(sales);
    expect(list.items.every((x) => x.customerId === customerId)).toBe(true);
  });

  it("arşivli ürün yeni teklife eklenemez", async () => {
    await expect(
      svc.createQuote(sales, input({ items: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 20, productId: archivedProductId }] })),
    ).rejects.toThrow(/arşivli/);
  });

  it("gönderilince sürüm donar, düzenleme için yeni revizyon gerekir", async () => {
    const q = await svc.createQuote(sales, input());
    await svc.markSent(sales, q.id);
    const rev = await db.quoteRevision.findUnique({ where: { quoteId_revision: { quoteId: q.id, revision: 1 } } });
    expect((rev?.snapshot as { totals: { grandTotal: string } }).totals.grandTotal).toBe("226800");
    await expect(svc.updateQuote(sales, q.id, input({ title: "değişti" }))).rejects.toThrow(/yeni revizyon/);
    await svc.newRevision(sales, q.id);
    const up = await svc.updateQuote(sales, q.id, input({ title: "R2", items: [{ description: "Tek", quantity: 1, unitPrice: 100, vatRate: 20 }] }));
    expect(up.currentRevision).toBe(2);
    expect(up.grandTotal.toString()).toBe("120");
    // eski revizyon değişmedi
    const old = await db.quoteRevision.findUnique({ where: { quoteId_revision: { quoteId: q.id, revision: 1 } } });
    expect((old?.snapshot as { title: string }).title).toBe("Sistem destek");
  });

  it("faturalanmış teklif silinemez; Paraşüt kopyası varken yazma kapalıysa silinmez", async () => {
    const q = await svc.createQuote(sales, input());
    await db.quote.update({ where: { id: q.id }, data: { invoicedAt: new Date() } });
    await expect(svc.deleteQuote(sales, q.id, true)).rejects.toThrow(/Faturalanmış/);

    const q2 = await svc.createQuote(sales, input());
    await expect(svc.deleteQuote(sales, q2.id, false)).rejects.toThrow(/onaylanmadı/);
    await db.quote.update({ where: { id: q2.id }, data: { parasutSalesOfferId: "999" } });
    await expect(svc.deleteQuote(sales, q2.id, true)).rejects.toThrow(/yazma kapalı/);
    expect(await db.quote.findUnique({ where: { id: q2.id } })).not.toBeNull();

    const q3 = await svc.createQuote(sales, input());
    await svc.deleteQuote(sales, q3.id, true);
    expect(await db.quote.findUnique({ where: { id: q3.id } })).toBeNull();
    expect(await db.auditLog.count({ where: { entity: "quote", entityId: q3.id, action: "delete" } })).toBe(1);
  });

  it("Paraşüt teklif kopyası: doğru gövde, kimlik saklanır", async () => {
    const q = await svc.createQuote(sales, input({ currency: "USD", exchangeRate: 42.5 }));
    const sent: { method: string; path: string; body: unknown }[] = [];
    const fake = {
      post: async (path: string, body: unknown) => {
        sent.push({ method: "POST", path, body });
        return { data: { id: "3001", type: "sales_offers", attributes: {} } };
      },
      put: async (path: string, body: unknown) => {
        sent.push({ method: "PUT", path, body });
        return { data: { id: "3001", type: "sales_offers", attributes: {} } };
      },
    } as unknown as ParasutClient;
    await offers.pushQuoteOffer(q.id, { client: fake });
    await offers.pushQuoteOffer(q.id, { client: fake });
    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual(["POST sales_offers", "PUT sales_offers/3001"]);
    const body = sent[0].body as { data: { attributes: Record<string, unknown>; relationships: { contact: { data: { id: string } }; details: { data: { attributes: Record<string, unknown>; relationships?: unknown }[] } } } };
    expect(body.data.attributes).toMatchObject({ currency: "USD", exchange_rate: 42.5, issue_date: "2026-12-11", due_date: "2026-12-26" });
    expect(body.data.relationships.contact.data.id).toBe("555");
    expect(body.data.attributes).not.toHaveProperty("order_no"); // numara Paraşüt'e bırakılır
    expect(body.data.attributes.description).toBe("Sistem destek");
    expect(body.data.relationships.details.data[0]).toMatchObject({ attributes: { quantity: 12, unit_price: 15000, vat_rate: 20 }, relationships: { product: { data: { id: "77" } } } });
    expect(body.data.relationships.details.data[1].attributes).toMatchObject({ discount_type: "percentage", discount_value: 10 });
    expect(await db.quote.findUnique({ where: { id: q.id } })).toMatchObject({ parasutSalesOfferId: "3001", syncStatus: "SYNCED" });
  });
});

/** Fatura aktarımı (veritabanı). TEST_DATABASE_URL gerekir; Paraşüt'e istek atılmaz (sahte istemci). */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/auth/current-user";
import type { ParasutClient } from "@/lib/parasut/client";
import { ALL_PERMISSIONS } from "@/lib/auth/permissions";

const enqueued: { name: string; data: unknown }[] = [];
vi.mock("@/lib/jobs/boss", async (orig) => {
  const real = await orig<typeof import("@/lib/jobs/boss")>();
  return {
    ...real,
    enqueue: async (name: string, data: unknown) => {
      enqueued.push({ name, data });
      return "job";
    },
  };
});

const url = process.env.TEST_DATABASE_URL;

type Call = { method: string; path: string; body?: unknown; query?: unknown };
function fakeClient(handlers: Partial<Record<string, (c: Call) => unknown>>) {
  const calls: Call[] = [];
  const run = (method: string) => async (path: string, a?: unknown, b?: unknown) => {
    const c: Call = method === "GET" ? { method, path, query: (a as { query?: unknown })?.query } : { method, path, body: a };
    void b;
    calls.push(c);
    const h = handlers[`${method} ${path}`] ?? handlers[`${method} *`];
    if (!h) throw new Error(`Beklenmeyen istek: ${method} ${path}`);
    return h(c);
  };
  const client = { get: run("GET"), post: run("POST"), put: run("PUT"), patch: run("PATCH") } as unknown as ParasutClient;
  return { client, calls };
}

describe.skipIf(!url)("fatura aktarımı (veritabanı)", () => {
  let db: typeof import("@/lib/db").db;
  let inv: typeof import("@/lib/parasut/invoices");
  let svc: typeof import("@/lib/invoices/service");
  let errors: typeof import("@/lib/parasut/errors");
  let envMod: typeof import("@/lib/env");
  let admin: CurrentUser;
  let sales: CurrentUser;
  let customerId: string;
  let quoteId: string;
  let installmentId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    inv = await import("@/lib/parasut/invoices");
    svc = await import("@/lib/invoices/service");
    errors = await import("@/lib/parasut/errors");
    envMod = await import("@/lib/env");
    await db.$executeRawUnsafe(
      "TRUNCATE invoice_requests, installments, contracts, contract_templates, files, quote_items, quote_revisions, quotes, number_sequences, products, contact_persons, data_deletion_requests, customers, sync_errors, audit_logs, sessions, users, role_permissions, roles, settings, parasut_connection RESTART IDENTITY CASCADE",
    );
    const role = await db.role.create({ data: { key: "t", name: "t" } });
    const u1 = await db.user.create({ data: { name: "Yönetici", email: "y@t.test", passwordHash: "x", roleId: role.id } });
    const u2 = await db.user.create({ data: { name: "Satış", email: "s@t.test", passwordHash: "x", roleId: role.id } });
    admin = { id: u1.id, name: "Yönetici", email: "y@t.test", roleKey: "yonetici", roleName: "Yönetici", permissions: ALL_PERMISSIONS };
    sales = {
      id: u2.id,
      name: "Satış",
      email: "s@t.test",
      roleKey: "satis",
      roleName: "Satış",
      permissions: ["customers.read.own", "quotes.read.own", "quotes.write", "contracts.read.own", "contracts.write", "invoices.create"],
    };
    customerId = (
      await db.customer.create({ data: { title: "Müşteri A", ownerId: u2.id, parasutContactId: "555", taxNumber: "1234567890", taxOffice: "Kadıköy", city: "İstanbul" } })
    ).id;
    const q = await db.quote.create({
      data: {
        number: "TKL-2026-0001",
        customerId,
        ownerId: u2.id,
        title: "Sistem destek",
        status: "SENT",
        issueDate: new Date("2026-12-11"),
        currency: "TRL",
        parasutSalesOfferId: "3001",
        subtotal: 180000,
        vatTotal: 36000,
        grandTotal: 216000,
        items: {
          create: [
            { position: 0, description: "Destek", quantity: 12, unit: "Ay", unitPrice: 15000, vatRate: 20, lineNet: 180000, lineVat: 36000 },
          ],
        },
      },
    });
    quoteId = q.id;
    const type = await db.contractType.upsert({ where: { id: "ct_sistem_destek" }, update: {}, create: { id: "ct_sistem_destek", key: "sistem_destek", name: "Sistem destek" } });
    const c = await db.contract.create({
      data: {
        number: "SZL-2026-0001",
        typeId: type.id,
        counterparty: "CUSTOMER",
        customerId,
        ownerId: u2.id,
        title: "Destek sözleşmesi",
        body: "Metin",
        status: "SIGNED",
        installments: { create: [{ dueDate: new Date("2026-12-15"), description: "Aralık 2026", amount: 15000, currency: "TRL", vatRate: 20 }] },
      },
      include: { installments: true },
    });
    installmentId = c.installments[0].id;
  });

  beforeEach(() => {
    enqueued.length = 0;
  });

  afterAll(() => {
    process.env.PARASUT_WRITES_ENABLED = "false";
    envMod.resetEnvCache();
  });

  it("yazma kapalıyken Faturala reddedilir", async () => {
    await expect(svc.requestQuoteInvoice(sales, quoteId, "2026-12-11", null)).rejects.toThrow(/yazma kapalı/);
    expect(await db.invoiceRequest.count()).toBe(0);
  });

  it("Gönder yetkisi olmayan (Satış) gönderemez", async () => {
    await expect(svc.sendInvoiceRequest(sales, "yok")).rejects.toThrow();
    expect(sales.permissions.includes("invoices.send")).toBe(false);
  });

  it("yazma açıkken: teklif talebi oluşur, teklif kabul edilir, iş kuyruğa girer; ikinci talep reddedilir", async () => {
    process.env.PARASUT_WRITES_ENABLED = "true";
    envMod.resetEnvCache();
    await db.parasutConnection.create({
      data: { companyId: "1", accessTokenEnc: "x", refreshTokenEnc: "x", accessExpiresAt: new Date(Date.now() + 3600e3), refreshedAt: new Date() },
    });
    const r = await svc.requestQuoteInvoice(sales, quoteId, "2026-12-11", "2026-12-25");
    expect(r.status).toBe("PENDING");
    expect((await db.quote.findUnique({ where: { id: quoteId } }))?.status).toBe("ACCEPTED");
    expect(enqueued.map((e) => e.name)).toEqual(["parasut.invoice.create"]);
    await expect(svc.requestQuoteInvoice(sales, quoteId, "2026-12-11", null)).rejects.toThrow(/zaten fatura talebi/);
  });

  it("teklif faturası: sales_offer bağlantısı ve tekil anahtar ile oluşturulur", async () => {
    const req = (await db.invoiceRequest.findUnique({ where: { quoteId } }))!;
    const { client, calls } = fakeClient({
      "GET sales_invoices/find_by_external_reference_key": () => {
        throw new errors.ParasutError("bulunamadı", 404);
      },
      "POST sales_invoices": () => ({ data: { id: "9001", type: "sales_invoices", attributes: { invoice_no: null, net_total: "216000.0", currency: "TRL" } } }),
    });
    await inv.createInvoice(req.id, { client });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET sales_invoices/find_by_external_reference_key", "POST sales_invoices"]);
    expect(calls[0].query).toEqual({ external_reference_key: req.externalReferenceKey });
    const body = calls[1].body as { data: { attributes: Record<string, unknown>; relationships: Record<string, { data: unknown }> } };
    expect(body.data.attributes).toMatchObject({ item_type: "invoice", issue_date: "2026-12-11", due_date: "2026-12-25", currency: "TRL", tax_number: "1234567890" });
    expect(body.data.relationships.contact.data).toEqual({ id: "555", type: "contacts" });
    expect(body.data.relationships.sales_offer.data).toEqual({ id: "3001", type: "sales_offers" });
    expect(body.data.relationships.external_reference_key.data).toEqual({ type: "external_reference_keys", attributes: { key: req.externalReferenceKey } });
    expect((body.data.relationships.details.data as { attributes: unknown }[])[0].attributes).toMatchObject({ quantity: 12, unit_price: 15000, vat_rate: 20 });
    const after = await db.invoiceRequest.findUnique({ where: { id: req.id } });
    expect(after).toMatchObject({ status: "CREATED", parasutInvoiceId: "9001", method: "linked" });
    expect((await db.quote.findUnique({ where: { id: quoteId } }))?.invoicedAt).not.toBeNull();
    expect(enqueued.map((e) => e.name)).toContain("parasut.offer.status");
    // Tekrar çalışırsa yeni istek atılmaz
    const again = fakeClient({});
    await inv.createInvoice(req.id, { client: again.client });
    expect(again.calls).toHaveLength(0);
  });

  it("taksit faturası: 422 (aynı anahtar) gelirse mevcut fatura alınır, ikinci fatura açılmaz", async () => {
    const r = await svc.requestInstallmentInvoice(sales, installmentId, "2026-12-15", null);
    const { client, calls } = fakeClient({
      "GET sales_invoices/find_by_external_reference_key": () => ({ data: null }),
      "POST sales_invoices": () => {
        throw new errors.ParasutError("Unprocessable", 422, { errors: [{ title: "dup", meta: { sales_invoice_id: 9002 } }] });
      },
      "GET sales_invoices/9002": () => ({ data: { id: "9002", type: "sales_invoices", attributes: { invoice_no: null, net_total: "18000", currency: "TRL" } } }),
    });
    await inv.createInvoice(r.id, { client });
    const body = calls[1].body as { data: { attributes: Record<string, unknown>; relationships: Record<string, { data: unknown }> } };
    expect(body.data.relationships).not.toHaveProperty("sales_offer");
    expect((body.data.relationships.details.data as { attributes: unknown }[])[0].attributes).toMatchObject({ quantity: 1, unit_price: 15000, vat_rate: 20 });
    expect(await db.invoiceRequest.findUnique({ where: { id: r.id } })).toMatchObject({ status: "CREATED", parasutInvoiceId: "9002", method: "direct" });
    expect((await db.installment.findUnique({ where: { id: installmentId } }))?.status).toBe("INVOICED");
  });

  it("Paraşüt hatası: talep HATA olur, Senkron Hataları'na düşer, yeniden denenebilir", async () => {
    // Yeni taksit
    const c = await db.contract.findFirst();
    const i2 = await db.installment.create({ data: { contractId: c!.id, dueDate: new Date("2027-01-15"), description: "Ocak 2027", amount: 15000, currency: "TRL", vatRate: 20 } });
    const r = await svc.requestInstallmentInvoice(admin, i2.id, "2027-01-15", null);
    const { client } = fakeClient({
      "GET sales_invoices/find_by_external_reference_key": () => ({ data: null }),
      "POST sales_invoices": () => {
        throw new errors.ParasutError("Kategori geçersiz", 422, { errors: [{ title: "geçersiz" }] });
      },
    });
    await expect(inv.createInvoice(r.id, { client })).rejects.toThrow();
    expect((await db.invoiceRequest.findUnique({ where: { id: r.id } }))?.status).toBe("ERROR");
    expect(await db.syncError.count({ where: { entityType: "invoice_request", entityId: r.id, resolvedAt: null } })).toBe(1);
    enqueued.length = 0;
    await svc.retryInvoiceRequest(admin, r.id);
    expect((await db.invoiceRequest.findUnique({ where: { id: r.id } }))?.status).toBe("PENDING");
    expect(enqueued.map((e) => e.name)).toEqual(["parasut.invoice.create"]);
  });

  it("Gönder: e-Fatura mükellefine e-Fatura (senaryo ayardan), izleme 'done' olunca GÖNDERİLDİ", async () => {
    const req = (await db.invoiceRequest.findUnique({ where: { quoteId } }))!;
    await db.setting.create({ data: { key: "invoices.eInvoiceScenario", value: "commercial" } });
    await svc.sendInvoiceRequest(admin, req.id);
    expect(enqueued.map((e) => e.name)).toEqual(["parasut.invoice.send"]);
    const { client, calls } = fakeClient({
      "GET e_invoice_inbox_checks": () => ({ data: [{ id: "1", type: "e_invoice_inbox_checks", attributes: { e_invoice_address: "urn:mail:defaultpk@a.com", inbox_type: "e_invoice" } }] }),
      "POST e_invoices": () => ({ data: { id: "tj-1", type: "trackable_jobs", attributes: { status: "running" } } }),
    });
    await inv.sendInvoice(req.id, { client });
    expect(calls[0].query).toEqual({ tax_number: "1234567890", issue_date: "2026-12-11" });
    expect(calls[1].body).toEqual({
      data: { type: "e_invoices", attributes: { scenario: "commercial", to: "urn:mail:defaultpk@a.com" }, relationships: { invoice: { data: { id: "9001", type: "sales_invoices" } } } },
    });
    expect(await db.invoiceRequest.findUnique({ where: { id: req.id } })).toMatchObject({ status: "SENDING", eDocKind: "E_INVOICE", trackableJobId: "tj-1" });

    const running = fakeClient({ "GET trackable_jobs/tj-1": () => ({ data: { id: "tj-1", type: "trackable_jobs", attributes: { status: "running" } } }) });
    await expect(inv.trackInvoice(req.id, { client: running.client })).rejects.toThrow(/sürüyor/);

    const done = fakeClient({
      "GET trackable_jobs/tj-1": () => ({ data: { id: "tj-1", type: "trackable_jobs", attributes: { status: "done" } } }),
      "GET sales_invoices/9001": () => ({ data: { id: "9001", type: "sales_invoices", attributes: { invoice_no: "SRV2026000000001" } } }),
    });
    await inv.trackInvoice(req.id, { client: done.client });
    expect(await db.invoiceRequest.findUnique({ where: { id: req.id } })).toMatchObject({ status: "SENT", invoiceNo: "SRV2026000000001" });
    await expect(svc.sendInvoiceRequest(admin, req.id)).rejects.toThrow(/zaten gönderildi/);
  });

  it("Gönder: mükellef değilse e-Arşiv; izleme hatasında tekrar gönderilebilir duruma döner", async () => {
    const req = (await db.invoiceRequest.findUnique({ where: { installmentId } }))!;
    await svc.sendInvoiceRequest(admin, req.id);
    const { client, calls } = fakeClient({
      "GET e_invoice_inbox_checks": () => ({ data: [] }),
      "POST e_archives": () => ({ data: { id: "tj-2", type: "trackable_jobs", attributes: { status: "running" } } }),
    });
    await inv.sendInvoice(req.id, { client });
    expect(calls[1].body).toEqual({ data: { type: "e_archives", attributes: {}, relationships: { sales_invoice: { data: { id: "9002", type: "sales_invoices" } } } } });
    const failed = fakeClient({ "GET trackable_jobs/tj-2": () => ({ data: { id: "tj-2", type: "trackable_jobs", attributes: { status: "error", errors: ["Adres eksik"] } } }) });
    await inv.trackInvoice(req.id, { client: failed.client });
    const after = await db.invoiceRequest.findUnique({ where: { id: req.id } });
    expect(after).toMatchObject({ status: "CREATED", eDocKind: "E_ARCHIVE" });
    expect(after?.error).toMatch(/Adres eksik/);
  });

  it("Gönder ayardan kapatılınca reddedilir", async () => {
    await db.setting.create({ data: { key: "invoices.sendEnabled", value: false } });
    const req = (await db.invoiceRequest.findUnique({ where: { installmentId } }))!;
    await expect(svc.sendInvoiceRequest(admin, req.id)).rejects.toThrow(/kapatılmış/);
  });
});

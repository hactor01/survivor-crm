/** Sözleşme servisi (veritabanı). TEST_DATABASE_URL gerekir. */
import { beforeAll, describe, expect, it } from "vitest";
import type { CurrentUser } from "@/lib/auth/current-user";
import { ALL_PERMISSIONS } from "@/lib/auth/permissions";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("sözleşmeler (veritabanı)", () => {
  let db: typeof import("@/lib/db").db;
  let svc: typeof import("@/lib/contracts/service");
  let expire: typeof import("@/lib/contracts/expire");
  let admin: CurrentUser;
  let finance: CurrentUser;
  let customerId: string;
  let employeeId: string;
  let typeId: string;
  let hrTypeId: string;
  let templateId: string;

  const base = (over: Record<string, unknown> = {}) => ({
    typeId,
    templateId,
    counterparty: "CUSTOMER" as const,
    customerId,
    employeeId: null,
    quoteId: null,
    title: "Sistem destek 2027",
    startDate: "2027-01-01",
    endDate: "2027-12-31",
    autoRenew: false,
    noticeDays: 30,
    amount: 10000,
    currency: "TRL" as const,
    vatRate: 20,
    billingPeriod: "QUARTERLY" as const,
    ownerId: null,
    ...over,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    svc = await import("@/lib/contracts/service");
    expire = await import("@/lib/contracts/expire");
    await db.$executeRawUnsafe(
      "TRUNCATE installments, contracts, contract_templates, files, quote_items, quote_revisions, quotes, number_sequences, contact_persons, data_deletion_requests, customers, audit_logs, sessions, users, role_permissions, roles, settings RESTART IDENTITY CASCADE",
    );
    const role = await db.role.create({ data: { key: "t", name: "t" } });
    const u1 = await db.user.create({ data: { name: "Yönetici", email: "y@t.test", passwordHash: "x", roleId: role.id } });
    const u2 = await db.user.create({ data: { name: "Ali Çalışan", email: "ali@t.test", passwordHash: "x", roleId: role.id } });
    employeeId = u2.id;
    admin = { id: u1.id, name: "Yönetici", email: "y@t.test", roleKey: "yonetici", roleName: "Yönetici", permissions: ALL_PERMISSIONS };
    finance = { id: u2.id, name: "Finans", email: "f@t.test", roleKey: "finans", roleName: "Finans", permissions: ["contracts.read.all", "customers.read.all"] };
    customerId = (await db.customer.create({ data: { title: "Örnek A.Ş.", taxNumber: "1234567890", taxOffice: "Kozyatağı" } })).id;
    typeId = (await db.contractType.findUniqueOrThrow({ where: { key: "sistem-destek" } })).id;
    hrTypeId = (await db.contractType.findUniqueOrThrow({ where: { key: "personel" } })).id;
    await db.setting.create({ data: { key: "company", value: { name: "Survivor Bilişim", taxNumber: "9999999999" } } });
    templateId = (await db.contractTemplate.create({
      data: { typeId, name: "Destek", body: "{{sirket_unvan}} ile {{musteri_unvan}} ({{musteri_vkn}}) arasında {{baslangic_tarihi}} – {{bitis_tarihi}}, {{tutar}} {{odeme_donemi}}." },
    })).id;
  });

  it("şablondan metin üretir, numara ve 3 aylık ödeme planı oluşturur", async () => {
    const c = await svc.createContract(admin, base());
    expect(c.number).toMatch(/^SZL-\d{4}-0001$/);
    expect(c.body).toBe("Survivor Bilişim ile Örnek A.Ş. (1234567890) arasında 01.01.2027 – 31.12.2027, ₺10.000,00 3 aylık.");
    const inst = await db.installment.findMany({ where: { contractId: c.id }, orderBy: { dueDate: "asc" } });
    expect(inst.map((i) => i.dueDate.toISOString().slice(0, 10))).toEqual(["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01"]);
  });

  it("eksik alan varken imzaya gönderilemez; imza ve fesih akışı", async () => {
    const c = await svc.createContract(admin, base());
    await svc.updateContract(admin, c.id, base(), "Metin [eksik: madde]");
    await expect(svc.transitionContract(admin, c.id, "SEND")).rejects.toThrow(/doldurulmamış/);
    await expect(svc.transitionContract(admin, c.id, "SIGN")).rejects.toThrow(/doldurulmamış/);
    await svc.updateContract(admin, c.id, base(), "Tam metin");
    await svc.transitionContract(admin, c.id, "SEND");
    await expect(svc.updateContract(admin, c.id, base(), "x")).rejects.toThrow(/taslak/);
    await svc.transitionContract(admin, c.id, "SIGN", { date: "2026-12-20" });
    await svc.transitionContract(admin, c.id, "TERMINATE", { date: "2027-05-15", reason: "Müşteri talebi" });
    const inst = await db.installment.findMany({ where: { contractId: c.id }, orderBy: { dueDate: "asc" } });
    expect(inst.map((i) => i.status)).toEqual(["PLANNED", "PLANNED", "CANCELLED", "CANCELLED"]);
  });

  it("çalışan sözleşmelerini yalnızca İK yetkisi görür", async () => {
    const hr = await svc.createContract(admin, base({ typeId: hrTypeId, templateId: null, counterparty: "EMPLOYEE", customerId: null, employeeId, billingPeriod: "NONE", amount: null }));
    expect(hr.employeeId).toBe(employeeId);
    expect(await svc.getContract(finance, hr.id)).toBeNull();
    expect(await svc.getContract(admin, hr.id)).not.toBeNull();
    const list = await svc.listContracts(finance);
    expect(list.items.every((x) => x.counterparty === "CUSTOMER")).toBe(true);
    await expect(svc.createContract(admin, base({ typeId: hrTypeId, templateId: null }))).rejects.toThrow(/çalışan olmalı/);
  });

  it("süresi dolan sözleşme otomatik kapanır, otomatik yenilenen kapanmaz", async () => {
    const a = await svc.createContract(admin, base({ templateId: null, startDate: "2025-01-01", endDate: "2025-12-31", billingPeriod: "NONE", amount: null }));
    const b = await svc.createContract(admin, base({ templateId: null, startDate: "2025-01-01", endDate: "2025-12-31", billingPeriod: "NONE", amount: null, autoRenew: true }));
    await svc.transitionContract(admin, a.id, "SIGN");
    await svc.transitionContract(admin, b.id, "SIGN");
    await expire.expireContracts();
    expect((await db.contract.findUnique({ where: { id: a.id } }))?.status).toBe("EXPIRED");
    expect((await db.contract.findUnique({ where: { id: b.id } }))?.status).toBe("SIGNED");
  });
});

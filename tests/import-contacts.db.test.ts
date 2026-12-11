/**
 * Veritabanı entegrasyon testi: Paraşüt cari içe aktarımı.
 * Yalnızca TEST_DATABASE_URL tanımlıysa çalışır (ör. postgresql://crm:crm@localhost:5432/survivor_crm_test).
 * Paraşüt'e gerçek istek atılmaz; sahte istemci kullanılır.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { ParasutClient } from "@/lib/parasut/client";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Paraşüt cari içe aktarımı (veritabanı)", () => {
  let db: typeof import("@/lib/db").db;
  let importContacts: typeof import("@/lib/parasut/contacts").importContacts;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    ({ importContacts } = await import("@/lib/parasut/contacts"));
    await db.$executeRawUnsafe(
      "TRUNCATE contact_persons, data_deletion_requests, customers, sync_errors, audit_logs, settings RESTART IDENTITY CASCADE",
    );
    await db.customer.create({ data: { title: "CRM'de Önceden Var A.Ş.", taxNumber: "2345678909" } });
  });

  it("yeni cariyi oluşturur, VKN ile bağlar, mükerrer VKN'yi hataya düşürür, Paraşüt'e yazmaz", async () => {
    const calls: string[] = [];
    const fake = {
      get: async (path: string) => {
        calls.push(`GET ${path}`);
        return {
          data: [
            {
              id: "101", type: "contacts",
              attributes: { name: "Yeni Firma Ltd.", contact_type: "company", tax_number: "1234567890", trl_balance: "250" },
              relationships: { contact_people: { data: [{ id: "900", type: "contact_people" }] } },
            },
            { id: "102", type: "contacts", attributes: { name: "Önceden Var", tax_number: "2345678909" } },
            { id: "103", type: "contacts", attributes: { name: "Mükerrer", tax_number: "1234567890" } },
            { id: "104", type: "contacts", attributes: { name: "Arşivli", archived: true } },
          ],
          included: [{ id: "900", type: "contact_people", attributes: { name: "Ayşe Deneme", email: "ayse@x.test" } }],
          meta: { total_pages: 1 },
        };
      },
      post: async () => { throw new Error("yazmamalı"); },
      put: async () => { throw new Error("yazmamalı"); },
      patch: async () => { throw new Error("yazmamalı"); },
    } as unknown as ParasutClient;

    const s = await importContacts({ client: fake });
    expect(s).toMatchObject({ scanned: 4, created: 1, linked: 1, duplicates: 1, updated: 0 });
    expect(calls.every((c) => c.startsWith("GET"))).toBe(true);

    const created = await db.customer.findUnique({ where: { parasutContactId: "101" }, include: { contactPersons: true } });
    expect(created?.title).toBe("Yeni Firma Ltd.");
    expect(created?.balanceTrl?.toString()).toBe("250");
    expect(created?.contactPersons[0]).toMatchObject({ name: "Ayşe Deneme", parasutContactPersonId: "900" });

    const linked = await db.customer.findUnique({ where: { taxNumber: "2345678909" } });
    expect(linked?.parasutContactId).toBe("102");
    expect(linked?.title).toBe("CRM'de Önceden Var A.Ş."); // CRM verisi ezilmez

    expect(await db.syncError.count({ where: { entityId: "103", resolvedAt: null } })).toBe(1);

    // İkinci çalıştırma: yeni kayıt açmaz, yalnızca bakiyeyi günceller
    const s2 = await importContacts({ client: fake });
    expect(s2).toMatchObject({ created: 0, linked: 0, updated: 2 });
  });
});

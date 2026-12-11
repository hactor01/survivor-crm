/** Paraşüt ürün senkronu (veritabanı). TEST_DATABASE_URL gerekir; Paraşüt'e istek atılmaz. */
import { beforeAll, describe, expect, it } from "vitest";
import type { ParasutClient } from "@/lib/parasut/client";

const url = process.env.TEST_DATABASE_URL;

function fakeClient(pages: Record<string, unknown>[][]) {
  const calls: string[] = [];
  const client = {
    get: async (path: string, opts: { query?: Record<string, unknown> }) => {
      calls.push(`GET ${path}`);
      const n = Number(opts.query?.["page[number]"] ?? 1);
      return { data: pages[n - 1] ?? [], meta: { total_pages: pages.length } };
    },
    post: async () => { throw new Error("yazmamalı"); },
    put: async () => { throw new Error("yazmamalı"); },
    patch: async () => { throw new Error("yazmamalı"); },
  } as unknown as ParasutClient;
  return { client, calls };
}

const prod = (id: string, attrs: Record<string, unknown>) => ({ id, type: "products", attributes: attrs });

describe.skipIf(!url)("Paraşüt ürün senkronu (veritabanı)", () => {
  let db: typeof import("@/lib/db").db;
  let syncProducts: typeof import("@/lib/parasut/products").syncProducts;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    ({ syncProducts } = await import("@/lib/parasut/products"));
    await db.$executeRawUnsafe("TRUNCATE products, settings RESTART IDENTITY CASCADE");
  });

  it("sayfaları dolaşır, ekler, günceller, kaybolanı işaretler ama silmez", async () => {
    const first = fakeClient([
      [prod("1", { code: "A", name: "Destek", vat_rate: "20.0", list_price: "100", currency: "TRL", unit: "Ay" })],
      [prod("2", { name: "Lisans", vat_rate: 20, list_price: "50.5", currency: "USD", buying_price: "30", archived: true })],
    ]);
    const s1 = await syncProducts({ client: first.client });
    expect(s1).toMatchObject({ scanned: 2, created: 2, updated: 0, missing: 0 });
    expect(first.calls.every((c) => c === "GET products")).toBe(true);

    const lisans = await db.product.findUnique({ where: { parasutProductId: "2" } });
    expect(lisans).toMatchObject({ name: "Lisans", currency: "USD", archived: true });
    expect(lisans?.buyingPrice?.toString()).toBe("30");

    // Aynı veri: değişmedi. Ürün 1 fiyatı değişti, ürün 2 Paraşüt'te yok.
    const second = fakeClient([[prod("1", { code: "A", name: "Destek", vat_rate: "20", list_price: "120", currency: "TRL", unit: "Ay" })]]);
    const s2 = await syncProducts({ client: second.client });
    expect(s2).toMatchObject({ scanned: 1, created: 0, updated: 1, missing: 1 });
    expect((await db.product.findUnique({ where: { parasutProductId: "1" } }))?.listPrice?.toString()).toBe("120");
    expect(await db.product.findUnique({ where: { parasutProductId: "2" } })).toMatchObject({ missingInParasut: true });

    const s3 = await syncProducts({ client: second.client });
    expect(s3).toMatchObject({ updated: 0, unchanged: 1, missing: 0 });
    expect(await db.product.count()).toBe(2);
  });
});

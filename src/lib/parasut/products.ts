import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { resolveSyncErrors } from "@/lib/sync-errors";
import { paginate, parasut, type ParasutClient, type Resource } from "./client";

/**
 * Ürünlerin ana kaydı Paraşüt'tedir. CRM ürünleri yalnızca okur; Paraşüt'e ürün yazmaz, silmez.
 * Bir ürün Paraşüt'te arşivlenirse CRM'de de arşivli görünür ve yeni teklife eklenemez.
 */
export const JOB_SYNC_PRODUCTS = "parasut.products.sync";

export type ProductAttributes = {
  code?: string | null;
  name?: string | null;
  unit?: string | null;
  vat_rate?: string | number | null;
  list_price?: string | number | null;
  currency?: string | null;
  buying_price?: string | number | null;
  buying_currency?: string | null;
  inventory_tracking?: boolean | null;
  stock_count?: string | number | null;
  archived?: boolean | null;
};

export type ProductSyncSummary = {
  scanned: number;
  created: number;
  updated: number;
  unchanged: number;
  missing: number;
  finishedAt: string;
};

const dec = (v: unknown, digits = 4): string | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(digits) : null;
};

/** Paraşüt ürünü → CRM ürün alanları */
export function productToData(r: Resource<ProductAttributes>) {
  const a = r.attributes;
  return {
    parasutProductId: r.id,
    code: a.code?.trim() || null,
    name: a.name?.trim() || `Paraşüt ürünü #${r.id}`,
    unit: a.unit?.trim() || null,
    vatRate: dec(a.vat_rate, 2) ?? "20.00",
    listPrice: dec(a.list_price),
    currency: a.currency || "TRL",
    buyingPrice: dec(a.buying_price),
    buyingCurrency: a.buying_currency || null,
    inventoryTracking: Boolean(a.inventory_tracking),
    stockCount: dec(a.stock_count),
    archived: Boolean(a.archived),
  };
}

type ProductData = ReturnType<typeof productToData>;

function sameAs(existing: Record<string, unknown>, next: ProductData) {
  return (Object.keys(next) as (keyof ProductData)[]).every((k) => {
    const a = existing[k];
    const b = next[k];
    if (a === null || a === undefined || b === null) return (a ?? null) === (b ?? null);
    if (typeof b === "string" && typeof a === "object") return Number(String(a)) === Number(b); // Decimal
    return a === b;
  });
}

/** Paraşüt'teki tüm ürünleri (arşivliler dahil) okur ve CRM'deki kopyayı günceller. */
export async function syncProducts(opts: { client?: ParasutClient; jobId?: string } = {}): Promise<ProductSyncSummary> {
  const client = opts.client ?? parasut;
  const startedAt = new Date();
  const summary: ProductSyncSummary = { scanned: 0, created: 0, updated: 0, unchanged: 0, missing: 0, finishedAt: "" };
  const seen = new Set<string>();

  for await (const page of paginate<ProductAttributes>(client, "products", { sort: "id" }, opts.jobId)) {
    for (const r of page.items) {
      summary.scanned++;
      seen.add(r.id);
      const data = productToData(r);
      const existing = await db.product.findUnique({ where: { parasutProductId: r.id } });
      if (!existing) {
        await db.product.create({ data: { ...data, lastSyncedAt: startedAt } });
        summary.created++;
      } else if (sameAs(existing as unknown as Record<string, unknown>, data) && !existing.missingInParasut) {
        await db.product.update({ where: { id: existing.id }, data: { lastSyncedAt: startedAt } });
        summary.unchanged++;
      } else {
        await db.product.update({ where: { id: existing.id }, data: { ...data, missingInParasut: false, lastSyncedAt: startedAt } });
        summary.updated++;
      }
    }
  }

  // Tarama eksiksiz bitti: Paraşüt'te artık bulunmayan ürünler CRM'de işaretlenir (silinmez).
  const missing = await db.product.updateMany({
    where: { parasutProductId: { notIn: [...seen] }, missingInParasut: false },
    data: { missingInParasut: true },
  });
  summary.missing = missing.count;

  summary.finishedAt = new Date().toISOString();
  await db.setting.upsert({
    where: { key: "parasut.lastProductSync" },
    create: { key: "parasut.lastProductSync", value: summary as unknown as Prisma.InputJsonValue },
    update: { value: summary as unknown as Prisma.InputJsonValue },
  });
  await resolveSyncErrors("import", "products");
  return summary;
}

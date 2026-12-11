import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { assertCan, can, ForbiddenError, type CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { nextNumber } from "@/lib/numbering";
import { parasut } from "@/lib/parasut/client";
import { ParasutError } from "@/lib/parasut/errors";
import { getConnection } from "@/lib/parasut/tokens";
import { calcTotals } from "./calc";
import type { QuoteInput } from "./schema";

export class QuoteRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuoteRuleError";
  }
}

export const STATUS_LABELS = { DRAFT: "Taslak", SENT: "Gönderildi", ACCEPTED: "Kabul edildi", REJECTED: "Reddedildi" } as const;

/** Satış yalnızca kendi tekliflerini görür. */
export function quoteVisibility(user: CurrentUser): Prisma.QuoteWhereInput {
  if (can(user, "quotes.read.all")) return {};
  if (can(user, "quotes.read.own")) return { OR: [{ ownerId: user.id }, { createdById: user.id }] };
  throw new ForbiddenError();
}

export async function listQuotes(
  user: CurrentUser,
  opts: { q?: string; status?: string; page?: number; archived?: boolean; customerId?: string; pageSize?: number } = {},
) {
  const pageSize = opts.pageSize ?? 25;
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const where: Prisma.QuoteWhereInput = {
    AND: [
      quoteVisibility(user),
      { archivedAt: opts.archived ? { not: null } : null },
      opts.status && opts.status in STATUS_LABELS ? { status: opts.status as keyof typeof STATUS_LABELS } : {},
      opts.customerId ? { customerId: opts.customerId } : {},
      q
        ? {
            OR: [
              { number: { contains: q, mode: "insensitive" } },
              { title: { contains: q, mode: "insensitive" } },
              { customer: { title: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {},
    ],
  };
  const [items, total] = await Promise.all([
    db.quote.findMany({
      where,
      include: { customer: { select: { id: true, title: true } }, owner: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.quote.count({ where }),
  ]);
  return { items, total, page, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getQuote(user: CurrentUser, id: string) {
  return db.quote.findFirst({
    where: { AND: [{ id }, quoteVisibility(user)] },
    include: {
      items: { orderBy: { position: "asc" }, include: { product: { select: { id: true, code: true, name: true, archived: true, missingInParasut: true } } } },
      customer: true,
      owner: { select: { id: true, name: true, email: true } },
      revisions: { orderBy: { revision: "desc" }, select: { id: true, revision: true, createdAt: true, createdById: true } },
    },
  });
}

async function assertCustomerUsable(user: CurrentUser, customerId: string) {
  const where: Prisma.CustomerWhereInput = can(user, "customers.read.all") ? { id: customerId } : { id: customerId, ownerId: user.id };
  const c = await db.customer.findFirst({ where });
  if (!c) throw new QuoteRuleError("Müşteri bulunamadı veya bu müşteriye erişiminiz yok.");
  if (c.anonymizedAt) throw new QuoteRuleError("Anonimleştirilmiş müşteriye teklif hazırlanamaz.");
  if (c.archivedAt) throw new QuoteRuleError("Arşivdeki müşteriye teklif hazırlanamaz. Önce arşivden çıkarın.");
  return c;
}

/** Arşivli veya Paraşüt'te bulunamayan ürün yeni kaleme eklenemez (mevcut kalemde kalabilir). */
async function assertProductsUsable(input: QuoteInput, existingProductIds: Set<string> = new Set()) {
  const ids = [...new Set(input.items.map((i) => i.productId).filter((x): x is string => !!x))].filter((id) => !existingProductIds.has(id));
  if (!ids.length) return;
  const products = await db.product.findMany({ where: { id: { in: ids } } });
  if (products.length !== ids.length) throw new QuoteRuleError("Kalemlerden birindeki ürün bulunamadı.");
  const bad = products.find((p) => p.archived || p.missingInParasut);
  if (bad) throw new QuoteRuleError(`"${bad.name}" arşivli olduğu için teklife eklenemez.`);
}

function itemsData(input: QuoteInput) {
  const totals = calcTotals(input.items);
  const items = input.items.map((i, idx) => ({
    position: idx + 1,
    productId: i.productId ?? null,
    description: i.description,
    quantity: i.quantity,
    unit: i.unit ?? null,
    unitPrice: i.unitPrice,
    discountType: i.discountValue ? i.discountType ?? null : null,
    discountValue: i.discountValue && i.discountType ? i.discountValue : null,
    vatRate: i.vatRate,
    lineNet: totals.items[idx].net,
    lineVat: totals.items[idx].vat,
  }));
  return {
    items,
    totals: { subtotal: totals.subtotal, discountTotal: totals.discountTotal, vatTotal: totals.vatTotal, grandTotal: totals.grandTotal },
  };
}

function ownerFor(user: CurrentUser, requested: string | null | undefined) {
  if (can(user, "quotes.read.all")) return requested ?? user.id;
  return user.id;
}

const toDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);

export async function createQuote(user: CurrentUser, input: QuoteInput) {
  assertCan(user, "quotes.write");
  await assertCustomerUsable(user, input.customerId);
  await assertProductsUsable(input);
  const { items, totals } = itemsData(input);
  return db.$transaction(async (tx) => {
    const number = await nextNumber(tx, "TKL");
    const q = await tx.quote.create({
      data: {
        number,
        customerId: input.customerId,
        ownerId: ownerFor(user, input.ownerId),
        title: input.title,
        issueDate: toDate(input.issueDate)!,
        validUntil: toDate(input.validUntil),
        currency: input.currency,
        exchangeRate: input.exchangeRate,
        exchangeRateSource: input.exchangeRate ? input.exchangeRateSource ?? "manual" : null,
        notes: input.notes ?? null,
        internalNotes: input.internalNotes ?? null,
        ...totals,
        createdById: user.id,
        items: { create: items },
      },
    });
    await audit(tx, { userId: user.id, entity: "quote", entityId: q.id, action: "create", changes: { number, grandTotal: totals.grandTotal, currency: input.currency } });
    return q;
  });
}

async function loadEditable(user: CurrentUser, id: string) {
  assertCan(user, "quotes.write");
  const q = await getQuote(user, id);
  if (!q) throw new QuoteRuleError("Teklif bulunamadı.");
  if (q.invoicedAt) throw new QuoteRuleError("Faturalanmış teklif değiştirilemez.");
  if (q.archivedAt) throw new QuoteRuleError("Arşivdeki teklif değiştirilemez.");
  return q;
}

export async function updateQuote(user: CurrentUser, id: string, input: QuoteInput) {
  const q = await loadEditable(user, id);
  if (q.status !== "DRAFT") throw new QuoteRuleError("Gönderilmiş teklif değiştirilemez. Önce yeni revizyon açın.");
  if (input.customerId !== q.customerId) await assertCustomerUsable(user, input.customerId);
  await assertProductsUsable(input, new Set(q.items.map((i) => i.productId).filter((x): x is string => !!x)));
  if (q.parasutSalesOfferId && input.customerId !== q.customerId) {
    throw new QuoteRuleError("Paraşüt'e kopyalanmış teklifin müşterisi değiştirilemez.");
  }
  const { items, totals } = itemsData(input);
  return db.$transaction(async (tx) => {
    await tx.quoteItem.deleteMany({ where: { quoteId: id } }); // CRM içi kalem yenileme; Paraşüt'e etkisi yok
    const after = await tx.quote.update({
      where: { id },
      data: {
        customerId: input.customerId,
        ownerId: ownerFor(user, input.ownerId ?? q.ownerId),
        title: input.title,
        issueDate: toDate(input.issueDate)!,
        validUntil: toDate(input.validUntil),
        currency: input.currency,
        exchangeRate: input.exchangeRate,
        exchangeRateSource: input.exchangeRate ? input.exchangeRateSource ?? "manual" : null,
        notes: input.notes ?? null,
        internalNotes: input.internalNotes ?? null,
        ...totals,
        items: { create: items },
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { items: _i, customer: _c, owner: _o, revisions: _r, ...plain } = q;
    await audit(tx, { userId: user.id, entity: "quote", entityId: id, action: "update", before: plain, after });
    return after;
  });
}

/** Gönderilen sürümün değişmez kopyası */
async function snapshot(tx: Prisma.TransactionClient, quoteId: string, userId: string) {
  const q = await tx.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { items: { orderBy: { position: "asc" } }, customer: true } });
  const data = {
    number: q.number,
    revision: q.currentRevision,
    title: q.title,
    issueDate: q.issueDate.toISOString().slice(0, 10),
    validUntil: q.validUntil?.toISOString().slice(0, 10) ?? null,
    currency: q.currency,
    exchangeRate: q.exchangeRate?.toString() ?? null,
    notes: q.notes,
    customer: {
      title: q.customer.title, taxNumber: q.customer.taxNumber, taxOffice: q.customer.taxOffice, address: q.customer.address,
      district: q.customer.district, city: q.customer.city, email: q.customer.email, phone: q.customer.phone,
    },
    items: q.items.map((i) => ({
      description: i.description, quantity: i.quantity.toString(), unit: i.unit, unitPrice: i.unitPrice.toString(),
      discountType: i.discountType, discountValue: i.discountValue?.toString() ?? null, vatRate: i.vatRate.toString(),
      lineNet: i.lineNet.toString(), lineVat: i.lineVat.toString(),
    })),
    totals: { subtotal: q.subtotal.toString(), discountTotal: q.discountTotal.toString(), vatTotal: q.vatTotal.toString(), grandTotal: q.grandTotal.toString() },
  };
  await tx.quoteRevision.upsert({
    where: { quoteId_revision: { quoteId, revision: q.currentRevision } },
    create: { quoteId, revision: q.currentRevision, snapshot: data, createdById: userId },
    update: {},
  });
}

async function scheduleOfferPush(quoteId: string) {
  if (!env().PARASUT_WRITES_ENABLED || !(await getConnection())) return false;
  await db.quote.update({ where: { id: quoteId }, data: { syncStatus: "PENDING" } });
  await enqueue(QUEUES.pushOffer, { quoteId }, quoteId);
  return true;
}

/** Teklif müşteriye gönderildi: sürüm dondurulur ve Paraşüt'e kopyalanır (yazma açıksa). */
export async function markSent(user: CurrentUser, id: string) {
  const q = await loadEditable(user, id);
  if (q.status !== "DRAFT") throw new QuoteRuleError("Yalnızca taslak teklif gönderildi olarak işaretlenebilir.");
  await db.$transaction(async (tx) => {
    await tx.quote.update({ where: { id }, data: { status: "SENT" } });
    await snapshot(tx, id, user.id);
    await audit(tx, { userId: user.id, entity: "quote", entityId: id, action: "sent", changes: { revision: q.currentRevision } });
  });
  return scheduleOfferPush(id);
}

/** Gönderilmiş/reddedilmiş teklifte değişiklik için yeni revizyon açar. */
export async function newRevision(user: CurrentUser, id: string) {
  const q = await loadEditable(user, id);
  if (q.status === "DRAFT") throw new QuoteRuleError("Teklif zaten taslak; doğrudan düzenleyebilirsiniz.");
  await db.$transaction(async (tx) => {
    await tx.quote.update({
      where: { id },
      data: { status: "DRAFT", currentRevision: q.currentRevision + 1, acceptedAt: null, acceptedByName: null, rejectedAt: null, rejectReason: null },
    });
    await audit(tx, { userId: user.id, entity: "quote", entityId: id, action: "revision", changes: { revision: [q.currentRevision, q.currentRevision + 1] } });
  });
}

export async function setOutcome(user: CurrentUser, id: string, outcome: "ACCEPTED" | "REJECTED", note: string | null) {
  const q = await loadEditable(user, id);
  if (q.status !== "SENT") throw new QuoteRuleError("Yalnızca gönderilmiş teklif kabul veya red olarak işaretlenebilir.");
  await db.$transaction(async (tx) => {
    await tx.quote.update({
      where: { id },
      data:
        outcome === "ACCEPTED"
          ? { status: "ACCEPTED", acceptedAt: new Date(), acceptedByName: note }
          : { status: "REJECTED", rejectedAt: new Date(), rejectReason: note },
    });
    await audit(tx, { userId: user.id, entity: "quote", entityId: id, action: outcome === "ACCEPTED" ? "accepted" : "rejected", changes: { note } });
  });
  if (q.parasutSalesOfferId && env().PARASUT_WRITES_ENABLED && (await getConnection())) {
    await enqueue(QUEUES.offerStatus, { quoteId: id }, id);
  }
}

/** Yalnızca CRM'de arşivler. Paraşüt'teki kopyaya dokunmaz. */
export async function setQuoteArchived(user: CurrentUser, id: string, archived: boolean) {
  assertCan(user, "quotes.write");
  const q = await getQuote(user, id);
  if (!q) throw new QuoteRuleError("Teklif bulunamadı.");
  await db.$transaction(async (tx) => {
    await tx.quote.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, entity: "quote", entityId: id, action: archived ? "archive" : "unarchive" });
  });
}

/**
 * Teklif silme. Kullanıcı onay penceresinde onaylamış olmalı (confirmed=true).
 * Faturalanmış teklif silinemez, yalnızca arşivlenir.
 * Paraşüt'te kopyası varsa önce o silinir (koddaki tek Paraşüt silme işlemi); başarısız olursa CRM'deki teklif de silinmez.
 */
export async function deleteQuote(user: CurrentUser, id: string, confirmed: boolean) {
  assertCan(user, "quotes.delete");
  if (!confirmed) throw new QuoteRuleError("Silme işlemi onaylanmadı.");
  const q = await getQuote(user, id);
  if (!q) throw new QuoteRuleError("Teklif bulunamadı.");
  if (q.invoicedAt || q.parasutInvoiceId) throw new QuoteRuleError("Faturalanmış teklif silinemez, yalnızca arşivlenebilir.");

  let parasutDeleted = false;
  if (q.parasutSalesOfferId) {
    if (!env().PARASUT_WRITES_ENABLED) {
      throw new QuoteRuleError("Bu teklifin Paraşüt'te kopyası var ve Paraşüt'e yazma kapalı. Teklifi arşivleyebilirsiniz.");
    }
    try {
      await parasut.destroySalesOffer(q.parasutSalesOfferId);
      parasutDeleted = true;
    } catch (err) {
      if (!(err instanceof ParasutError && err.status === 404)) {
        throw new QuoteRuleError(`Paraşüt'teki teklif silinemedi, CRM'deki teklif de silinmedi: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  await db.$transaction(async (tx) => {
    await tx.quote.delete({ where: { id } }); // kalemler ve revizyonlar birlikte silinir
    await audit(tx, {
      userId: user.id,
      entity: "quote",
      entityId: id,
      action: "delete",
      changes: { number: q.number, customer: q.customer.title, grandTotal: q.grandTotal.toString(), parasutSalesOfferId: q.parasutSalesOfferId, parasutDeleted },
    });
  });
}

/** Paraşüt kur servisinden (TCMB) döviz satış kurunu okur. */
export async function fetchExchangeRate(currency: string, date: string): Promise<number | null> {
  if (currency === "TRL") return null;
  if (!(await getConnection())) throw new QuoteRuleError("Kur için Paraşüt bağlantısı gerekli. Kuru elle girebilirsiniz.");
  const doc = await parasut.get<{ currency?: string; selling_rate?: string }>("exchange_rates", { query: { "filter[date]": date } });
  const list = Array.isArray(doc.data) ? doc.data : [doc.data];
  const hit = list.find((r) => r.attributes.currency === currency);
  const rate = hit ? Number(hit.attributes.selling_rate) : NaN;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

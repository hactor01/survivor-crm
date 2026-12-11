import "server-only";
import { audit } from "@/lib/audit";
import { assertCan, ForbiddenError, type CurrentUser } from "@/lib/auth/current-user";
import { contractVisibility, getContract } from "@/lib/contracts/service";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { getConnection } from "@/lib/parasut/tokens";
import { getQuote, quoteVisibility } from "@/lib/quotes/service";
import type { Prisma } from "@/generated/prisma/client";

export class InvoiceRuleError extends Error {}

export const INVOICE_STATUS_LABELS = {
  PENDING: "Paraşüt'e aktarılıyor",
  CREATED: "Paraşüt'te oluştu",
  SENDING: "Gönderiliyor",
  SENT: "Gönderildi (resmileşti)",
  ERROR: "Hata",
} as const;

export type InvoiceSettings = { sendEnabled: boolean; eInvoiceScenario: "basic" | "commercial" };

export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  const rows = await db.setting.findMany({ where: { key: { in: ["invoices.sendEnabled", "invoices.eInvoiceScenario"] } } });
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  return { sendEnabled: get("invoices.sendEnabled") !== false, eInvoiceScenario: get("invoices.eInvoiceScenario") === "commercial" ? "commercial" : "basic" };
}

async function assertWritable() {
  if (!env().PARASUT_WRITES_ENABLED) throw new InvoiceRuleError("Paraşüt'e yazma kapalı (PARASUT_WRITES_ENABLED=false). Fatura oluşturulamaz.");
  if (!(await getConnection())) throw new InvoiceRuleError("Paraşüt bağlantısı kurulmamış.");
}

const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
const isDate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Faturala (teklif): Paraşüt'te teklif kopyasına bağlı satış faturası oluşturur. */
export async function requestQuoteInvoice(user: CurrentUser, quoteId: string, issueDate: string, dueDate: string | null) {
  assertCan(user, "invoices.create");
  const q = await getQuote(user, quoteId);
  if (!q) throw new InvoiceRuleError("Teklif bulunamadı.");
  if (q.archivedAt) throw new InvoiceRuleError("Arşivdeki teklif faturalanamaz.");
  if (q.status !== "ACCEPTED" && q.status !== "SENT") throw new InvoiceRuleError("Yalnızca gönderilmiş veya kabul edilmiş teklif faturalanabilir.");
  if (q.invoicedAt || (await db.invoiceRequest.findUnique({ where: { quoteId } }))) throw new InvoiceRuleError("Bu teklif için zaten fatura talebi var.");
  if (!isDate(issueDate)) throw new InvoiceRuleError("Fatura tarihi geçersiz.");
  await assertWritable();
  const req = await db.$transaction(async (tx) => {
    if (q.status === "SENT") {
      await tx.quote.update({ where: { id: quoteId }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    }
    const r = await tx.invoiceRequest.create({
      data: { quoteId, issueDate: toDate(issueDate), dueDate: isDate(dueDate) ? toDate(dueDate) : null, requestedById: user.id },
    });
    await audit(tx, { userId: user.id, entity: "quote", entityId: quoteId, action: "invoice.request", changes: { invoiceRequestId: r.id, issueDate, dueDate } });
    return r;
  });
  await enqueue(QUEUES.createInvoice, { requestId: req.id }, req.id);
  return req;
}

/** Faturala (sözleşme taksiti) */
export async function requestInstallmentInvoice(user: CurrentUser, installmentId: string, issueDate: string, dueDate: string | null) {
  assertCan(user, "invoices.create");
  const inst = await db.installment.findUnique({ where: { id: installmentId } });
  if (!inst) throw new InvoiceRuleError("Taksit bulunamadı.");
  const c = await getContract(user, inst.contractId);
  if (!c) throw new InvoiceRuleError("Sözleşme bulunamadı.");
  if (c.counterparty !== "CUSTOMER" || !c.customerId) throw new InvoiceRuleError("Yalnızca müşteri sözleşmeleri faturalanır.");
  if (c.status !== "SIGNED") throw new InvoiceRuleError("Yalnızca yürürlükteki sözleşmenin taksiti faturalanabilir.");
  if (inst.status !== "PLANNED") throw new InvoiceRuleError("Bu taksit faturalanamaz (faturalanmış veya iptal).");
  if (await db.invoiceRequest.findUnique({ where: { installmentId } })) throw new InvoiceRuleError("Bu taksit için zaten fatura talebi var.");
  if (!isDate(issueDate)) throw new InvoiceRuleError("Fatura tarihi geçersiz.");
  await assertWritable();
  const req = await db.$transaction(async (tx) => {
    const r = await tx.invoiceRequest.create({
      data: { installmentId, issueDate: toDate(issueDate), dueDate: isDate(dueDate) ? toDate(dueDate) : null, requestedById: user.id },
    });
    await audit(tx, { userId: user.id, entity: "contract", entityId: c.id, action: "invoice.request", changes: { invoiceRequestId: r.id, installmentId, issueDate } });
    return r;
  });
  await enqueue(QUEUES.createInvoice, { requestId: req.id }, req.id);
  return req;
}

async function loadVisibleRequest(user: CurrentUser, id: string) {
  const r = await db.invoiceRequest.findUnique({ where: { id }, include: { installment: true } });
  if (!r) throw new InvoiceRuleError("Fatura talebi bulunamadı.");
  const visible = r.quoteId ? await getQuote(user, r.quoteId) : r.installment ? await getContract(user, r.installment.contractId) : null;
  if (!visible) throw new ForbiddenError();
  return r;
}

/** Gönder: e-Fatura veya e-Arşiv olarak resmileştir (yalnızca Muhasebe/Yönetici; ayardan kapatılabilir). */
export async function sendInvoiceRequest(user: CurrentUser, id: string) {
  assertCan(user, "invoices.send");
  if (!(await getInvoiceSettings()).sendEnabled) throw new InvoiceRuleError("Gönder butonu ayarlardan kapatılmış. Gönderimi Paraşüt'te yapın.");
  const r = await loadVisibleRequest(user, id);
  if (!r.parasutInvoiceId) throw new InvoiceRuleError("Fatura henüz Paraşüt'te oluşmadı.");
  if (r.status === "SENT" || r.status === "SENDING") throw new InvoiceRuleError("Fatura zaten gönderildi veya gönderiliyor.");
  await assertWritable();
  await db.$transaction(async (tx) => {
    await tx.invoiceRequest.update({ where: { id }, data: { status: "SENDING", sentById: user.id, error: null } });
    await audit(tx, { userId: user.id, entity: "invoice_request", entityId: id, action: "send" });
  });
  await enqueue(QUEUES.sendInvoice, { requestId: id }, id);
}

/** Hatalı talebi yeniden dener (aynı tekil anahtarla; ikinci fatura açılmaz). */
export async function retryInvoiceRequest(user: CurrentUser, id: string) {
  assertCan(user, "invoices.create");
  const r = await loadVisibleRequest(user, id);
  if (r.status !== "ERROR") throw new InvoiceRuleError("Yalnızca hatalı talep yeniden denenebilir.");
  await assertWritable();
  if (!r.parasutInvoiceId) {
    await db.invoiceRequest.update({ where: { id }, data: { status: "PENDING" } });
    await enqueue(QUEUES.createInvoice, { requestId: id }, id);
  } else {
    await db.invoiceRequest.update({ where: { id }, data: { status: "CREATED" } });
  }
  await audit(db, { userId: user.id, entity: "invoice_request", entityId: id, action: "retry" });
}

export async function listInvoiceRequests(user: CurrentUser, opts: { status?: string; page?: number } = {}) {
  const pageSize = 25;
  const page = Math.max(1, opts.page ?? 1);
  const or: Prisma.InvoiceRequestWhereInput[] = [];
  const attempt = (f: () => Prisma.InvoiceRequestWhereInput) => {
    try {
      or.push(f());
    } catch (e) {
      if (!(e instanceof ForbiddenError)) throw e;
    }
  };
  attempt(() => ({ quote: quoteVisibility(user) }));
  attempt(() => ({ installment: { contract: contractVisibility(user) } }));
  if (!or.length) throw new ForbiddenError();
  const where: Prisma.InvoiceRequestWhereInput = {
    AND: [{ OR: or }, opts.status && opts.status in INVOICE_STATUS_LABELS ? { status: opts.status as keyof typeof INVOICE_STATUS_LABELS } : {}],
  };
  const [items, total] = await Promise.all([
    db.invoiceRequest.findMany({
      where,
      include: {
        quote: { select: { id: true, number: true, title: true, grandTotal: true, currency: true, customer: { select: { title: true } } } },
        installment: { include: { contract: { select: { id: true, number: true, title: true, customer: { select: { title: true } } } } } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.invoiceRequest.count({ where }),
  ]);
  return { items, total, page, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

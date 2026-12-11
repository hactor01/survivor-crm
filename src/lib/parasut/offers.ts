import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { recordSyncError, resolveSyncErrors } from "@/lib/sync-errors";
import { parasut, type Document, type ParasutClient } from "./client";
import { ParasutError } from "./errors";

/**
 * CRM teklifi → Paraşüt sales_offers kopyası.
 * Teklifin ana kaydı CRM'dedir; Paraşüt'teki kopya "Faturala" adımında faturaya dönüştürülür.
 * NOT (test firmasında doğrulanacak): PUT ile kalemlerin tamamen yenilenip yenilenmediği.
 */
export const JOB_PUSH_OFFER = "parasut.offer.push";
export const JOB_OFFER_STATUS = "parasut.offer.status";

type QuoteForOffer = NonNullable<Awaited<ReturnType<typeof loadQuote>>>;

function loadQuote(id: string) {
  return db.quote.findUnique({
    where: { id },
    include: { customer: true, items: { orderBy: { position: "asc" }, include: { product: { select: { parasutProductId: true } } } } },
  });
}

const n = (v: { toString(): string } | null | undefined) => (v == null ? undefined : Number(v.toString()));
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : undefined);

export function quoteToOfferPayload(q: QuoteForOffer, contactId: string) {
  const c = q.customer;
  return {
    data: {
      ...(q.parasutSalesOfferId ? { id: q.parasutSalesOfferId } : {}),
      type: "sales_offers",
      attributes: {
        description: `${q.number} - ${q.title}`.slice(0, 250),
        issue_date: day(q.issueDate),
        due_date: day(q.validUntil),
        currency: q.currency,
        ...(q.currency !== "TRL" && q.exchangeRate ? { exchange_rate: n(q.exchangeRate) } : {}),
        order_no: `${q.number}${q.currentRevision > 1 ? ` R${q.currentRevision}` : ""}`,
        content: q.notes ?? undefined,
        contact_type: c.type === "COMPANY" ? "company" : "person",
        tax_number: c.taxNumber ?? undefined,
        tax_office: c.taxOffice ?? undefined,
        billing_address: c.address ?? undefined,
        city: c.city ?? undefined,
        district: c.district ?? undefined,
        is_abroad: c.isAbroad,
      },
      relationships: {
        contact: { data: { id: contactId, type: "contacts" } },
        details: {
          data: q.items.map((i) => ({
            type: "sales_offer_details",
            attributes: {
              description: i.description,
              quantity: n(i.quantity),
              unit_price: n(i.unitPrice),
              vat_rate: n(i.vatRate),
              ...(i.discountType && i.discountValue
                ? { discount_type: i.discountType === "PERCENT" ? "percentage" : "amount", discount_value: n(i.discountValue) }
                : {}),
            },
            ...(i.product && /^\d+$/.test(i.product.parasutProductId)
              ? { relationships: { product: { data: { id: i.product.parasutProductId, type: "products" } } } }
              : {}),
          })),
        },
      },
    },
  };
}

async function markError(quoteId: string, jobType: string, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  await db.quote.update({ where: { id: quoteId }, data: { syncStatus: "ERROR", lastSyncError: message.slice(0, 1000) } });
  await recordSyncError({ jobType, entityType: "quote", entityId: quoteId, message });
}

export async function pushQuoteOffer(quoteId: string, opts: { client?: ParasutClient; jobId?: string } = {}) {
  const client = opts.client ?? parasut;
  const q = await loadQuote(quoteId);
  if (!q) return { skipped: "Teklif bulunamadı" };
  if (q.invoicedAt) return { skipped: "Faturalanmış teklif güncellenmez" };
  try {
    if (!q.customer.parasutContactId) {
      // Önce müşteri Paraşüt'e aktarılmalı; iş yeniden denendiğinde devam eder.
      await enqueue(QUEUES.pushCustomer, { customerId: q.customerId }, q.customerId);
      throw new ParasutError("Müşteri henüz Paraşüt'te cariye bağlı değil; önce cari aktarılıyor, teklif sonra yeniden denenecek.", undefined, undefined, true);
    }
    const body = quoteToOfferPayload(q, q.customer.parasutContactId);
    const doc: Document = q.parasutSalesOfferId
      ? await client.put(`sales_offers/${q.parasutSalesOfferId}`, body, { jobId: opts.jobId, query: { include: "details" } })
      : await client.post("sales_offers", body, { jobId: opts.jobId, query: { include: "details" } });
    const offer = Array.isArray(doc.data) ? doc.data[0] : doc.data;
    await db.$transaction(async (tx) => {
      await tx.quote.update({
        where: { id: quoteId },
        data: { parasutSalesOfferId: offer.id, syncStatus: "SYNCED", lastSyncedAt: new Date(), lastSyncError: null },
      });
      await audit(tx, { userId: null, entity: "quote", entityId: quoteId, action: q.parasutSalesOfferId ? "parasut.offer.update" : "parasut.offer.create", changes: { parasutSalesOfferId: offer.id } });
    });
    await resolveSyncErrors("quote", quoteId);
    return { offerId: offer.id };
  } catch (err) {
    await markError(quoteId, JOB_PUSH_OFFER, err);
    throw err;
  }
}

const STATUS_MAP = { ACCEPTED: "accepted", REJECTED: "rejected", SENT: "waiting", DRAFT: "waiting" } as const;

export async function pushOfferStatus(quoteId: string, opts: { client?: ParasutClient; jobId?: string } = {}) {
  const client = opts.client ?? parasut;
  const q = await db.quote.findUnique({ where: { id: quoteId } });
  if (!q?.parasutSalesOfferId) return { skipped: "Paraşüt kopyası yok" };
  try {
    await client.patch(
      `sales_offers/${q.parasutSalesOfferId}/update_status`,
      { data: { id: q.parasutSalesOfferId, type: "sales_offers", attributes: { status: STATUS_MAP[q.status] } } },
      { jobId: opts.jobId },
    );
    await resolveSyncErrors("quote", quoteId);
    return { ok: true };
  } catch (err) {
    await recordSyncError({ jobType: JOB_OFFER_STATUS, entityType: "quote", entityId: quoteId, message: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

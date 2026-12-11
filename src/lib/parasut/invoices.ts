import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { recordSyncError, resolveSyncErrors } from "@/lib/sync-errors";
import { parasut, type Document, type ParasutClient, type Resource } from "./client";
import { ParasutError } from "./errors";
import { pushQuoteOffer } from "./offers";

/**
 * Fatura aktarımı. CRM fatura KESMEZ; Paraşüt'te satış faturası oluşturulmasını tetikler.
 * - Teklif: Paraşüt'teki teklif kopyasına bağlı fatura (sales_offer ilişkisi).
 * - Taksit: sözleşme taksiti için tek kalemli fatura.
 * Aynı talep için ikinci fatura açılmaz: external_reference_key (UUID) Paraşüt tarafında tekildir.
 * Gönder (e-Fatura / e-Arşiv) ayrı bir adımdır.
 */
export const JOB_CREATE_INVOICE = "parasut.invoice.create";
export const JOB_SEND_INVOICE = "parasut.invoice.send";
export const JOB_TRACK_INVOICE = "parasut.invoice.track";

type InvoiceAttrs = { invoice_no?: string | null; net_total?: string | number | null; currency?: string | null };
const n = (v: { toString(): string } | null | undefined) => (v == null ? undefined : Number(v.toString()));
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);
const single = <A>(doc: Document<A>): Resource<A> => (Array.isArray(doc.data) ? doc.data[0] : doc.data);

function loadRequest(id: string) {
  return db.invoiceRequest.findUnique({
    where: { id },
    include: {
      quote: { include: { customer: true, items: { orderBy: { position: "asc" }, include: { product: { select: { parasutProductId: true } } } } } },
      installment: { include: { contract: { include: { customer: true } } } },
    },
  });
}
type LoadedRequest = NonNullable<Awaited<ReturnType<typeof loadRequest>>>;

function customerOf(r: LoadedRequest) {
  return r.quote?.customer ?? r.installment?.contract.customer ?? null;
}

export function invoicePayload(r: LoadedRequest, contactId: string) {
  const c = customerOf(r)!;
  const common = {
    item_type: "invoice",
    issue_date: day(r.issueDate),
    due_date: day(r.dueDate ?? r.issueDate),
    tax_number: c.taxNumber ?? undefined,
    tax_office: c.taxOffice ?? undefined,
    billing_address: c.address ?? undefined,
    city: c.city ?? undefined,
    district: c.district ?? undefined,
    is_abroad: c.isAbroad,
  };
  const relationships: Record<string, unknown> = {
    contact: { data: { id: contactId, type: "contacts" } },
    external_reference_key: { data: { type: "external_reference_keys", attributes: { key: r.externalReferenceKey } } },
  };
  if (r.quote) {
    const q = r.quote;
    relationships.details = {
      data: q.items.map((i) => ({
        type: "sales_invoice_details",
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
    };
    if (q.parasutSalesOfferId) relationships.sales_offer = { data: { id: q.parasutSalesOfferId, type: "sales_offers" } };
    return {
      data: {
        type: "sales_invoices",
        attributes: {
          ...common,
          description: q.title.slice(0, 250),
          currency: q.currency,
          ...(q.currency !== "TRL" && q.exchangeRate ? { exchange_rate: n(q.exchangeRate) } : {}),
        },
        relationships,
      },
    };
  }
  const inst = r.installment!;
  relationships.details = {
    data: [
      {
        type: "sales_invoice_details",
        attributes: {
          description: `${inst.contract.title} – ${inst.description}`.slice(0, 250),
          quantity: 1,
          unit_price: n(inst.amount),
          vat_rate: n(inst.vatRate),
        },
      },
    ],
  };
  return {
    data: {
      type: "sales_invoices",
      attributes: { ...common, description: `${inst.contract.number} – ${inst.description}`.slice(0, 250), currency: inst.currency },
      relationships,
    },
  };
}

async function findExisting(client: ParasutClient, key: string, jobId?: string): Promise<Resource<InvoiceAttrs> | null> {
  try {
    const doc = await client.get<InvoiceAttrs>("sales_invoices/find_by_external_reference_key", { query: { external_reference_key: key }, jobId });
    const r = doc.data ? single(doc) : null;
    return r ?? null;
  } catch (err) {
    if (err instanceof ParasutError && err.status === 404) return null;
    throw err;
  }
}

async function fail(id: string, jobType: string, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  await db.invoiceRequest.update({ where: { id }, data: { status: "ERROR", error: message.slice(0, 2000) } });
  await recordSyncError({ jobType, entityType: "invoice_request", entityId: id, message });
}

async function markCreated(r: LoadedRequest, inv: Resource<InvoiceAttrs>) {
  await db.$transaction(async (tx) => {
    await tx.invoiceRequest.update({
      where: { id: r.id },
      data: {
        status: "CREATED",
        parasutInvoiceId: inv.id,
        invoiceNo: inv.attributes?.invoice_no ?? null,
        netTotal: inv.attributes?.net_total != null ? String(inv.attributes.net_total) : null,
        currency: inv.attributes?.currency ?? null,
        method: r.quote?.parasutSalesOfferId ? "linked" : "direct",
        error: null,
      },
    });
    if (r.quoteId) await tx.quote.update({ where: { id: r.quoteId }, data: { invoicedAt: new Date(), parasutInvoiceId: inv.id } });
    if (r.installmentId) await tx.installment.update({ where: { id: r.installmentId }, data: { status: "INVOICED" } });
    await audit(tx, {
      userId: null,
      entity: r.quoteId ? "quote" : "contract",
      entityId: r.quoteId ?? r.installment!.contractId,
      action: "parasut.invoice.created",
      changes: { invoiceRequestId: r.id, parasutInvoiceId: inv.id } as Prisma.InputJsonValue,
    });
  });
  await resolveSyncErrors("invoice_request", r.id);
}

/** Paraşüt'te faturayı oluşturur. Tekrar çalıştırılması güvenlidir (aynı anahtarla ikinci fatura açılmaz). */
export async function createInvoice(requestId: string, opts: { client?: ParasutClient; jobId?: string } = {}) {
  const client = opts.client ?? parasut;
  let r = await loadRequest(requestId);
  if (!r) return { skipped: "Talep bulunamadı" };
  if (r.parasutInvoiceId) return { invoiceId: r.parasutInvoiceId };
  try {
    const existing = await findExisting(client, r.externalReferenceKey, opts.jobId);
    if (existing) {
      await markCreated(r, existing);
      return { invoiceId: existing.id };
    }
    const customer = customerOf(r);
    if (!customer) throw new ParasutError("Faturalanacak müşteri bulunamadı.");
    if (!customer.parasutContactId) {
      await enqueue(QUEUES.pushCustomer, { customerId: customer.id }, customer.id);
      throw new ParasutError("Müşteri henüz Paraşüt'te cariye bağlı değil; önce cari aktarılıyor, fatura sonra yeniden denenecek.", undefined, undefined, true);
    }
    // Teklifin Paraşüt kopyası yoksa önce oluştur; fatura ona bağlanır.
    if (r.quote && !r.quote.parasutSalesOfferId) {
      await pushQuoteOffer(r.quote.id, { client, jobId: opts.jobId });
      r = (await loadRequest(requestId))!;
    }
    let inv: Resource<InvoiceAttrs>;
    try {
      inv = single(await client.post<InvoiceAttrs>("sales_invoices", invoicePayload(r, customer.parasutContactId), { jobId: opts.jobId }));
    } catch (err) {
      // Aynı anahtarla daha önce oluşturulmuş: mevcut faturayı al
      const meta = (err instanceof ParasutError && err.status === 422 ? (err.body as { errors?: { meta?: { sales_invoice_id?: string | number } }[] })?.errors?.[0]?.meta : undefined) ?? undefined;
      if (meta?.sales_invoice_id) {
        inv = single(await client.get<InvoiceAttrs>(`sales_invoices/${meta.sales_invoice_id}`, { jobId: opts.jobId }));
      } else throw err;
    }
    await markCreated(r, inv);
    if (r.quote?.parasutSalesOfferId) await enqueue(QUEUES.offerStatus, { quoteId: r.quote.id }, r.quote.id);
    return { invoiceId: inv.id };
  } catch (err) {
    await fail(requestId, JOB_CREATE_INVOICE, err);
    throw err;
  }
}

type InboxAttrs = { e_invoice_address?: string; inbox_type?: string };

/** Alıcı e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv olarak gönderir. */
export async function sendInvoice(requestId: string, opts: { client?: ParasutClient; jobId?: string; scenario?: "basic" | "commercial" } = {}) {
  const client = opts.client ?? parasut;
  const r = await loadRequest(requestId);
  if (!r?.parasutInvoiceId) return { skipped: "Fatura henüz oluşmadı" };
  if (r.status === "SENT") return { skipped: "Zaten gönderildi" };
  try {
    const customer = customerOf(r)!;
    let kind: "E_INVOICE" | "E_ARCHIVE" = "E_ARCHIVE";
    let to: string | null = null;
    if (customer.taxNumber && !customer.isAbroad) {
      try {
        const inbox = await client.get<InboxAttrs>("e_invoice_inbox_checks", {
          query: { tax_number: customer.taxNumber, issue_date: day(r.issueDate) },
          jobId: opts.jobId,
        });
        const list = Array.isArray(inbox.data) ? inbox.data : inbox.data ? [inbox.data] : [];
        to = list.find((x) => x.attributes.e_invoice_address)?.attributes.e_invoice_address ?? null;
        if (to) kind = "E_INVOICE";
      } catch (err) {
        if (err instanceof ParasutError && err.status === 503) {
          throw new ParasutError("Alıcının e-Fatura durumu şu an kontrol edilemiyor; daha sonra yeniden denenecek.", 503, undefined, true);
        }
        throw err;
      }
    }
    const scenario = opts.scenario ?? (((await db.setting.findUnique({ where: { key: "invoices.eInvoiceScenario" } }))?.value as string | undefined) === "commercial" ? "commercial" : "basic");
    const doc =
      kind === "E_INVOICE"
        ? await client.post("e_invoices", { data: { type: "e_invoices", attributes: { scenario, to }, relationships: { invoice: { data: { id: r.parasutInvoiceId, type: "sales_invoices" } } } } }, { jobId: opts.jobId })
        : await client.post("e_archives", { data: { type: "e_archives", attributes: {}, relationships: { sales_invoice: { data: { id: r.parasutInvoiceId, type: "sales_invoices" } } } } }, { jobId: opts.jobId });
    const job = single(doc);
    await db.invoiceRequest.update({ where: { id: r.id }, data: { status: "SENDING", eDocKind: kind, eDocTo: to, trackableJobId: job.id, error: null } });
    await enqueue(QUEUES.trackInvoice, { requestId: r.id }, r.id);
    return { trackableJobId: job.id, kind };
  } catch (err) {
    await fail(requestId, JOB_SEND_INVOICE, err);
    throw err;
  }
}

/** trackable_jobs ile resmileştirme sonucunu izler. Sürüyorsa yeniden denenmek üzere hata fırlatır. */
export async function trackInvoice(requestId: string, opts: { client?: ParasutClient; jobId?: string } = {}) {
  const client = opts.client ?? parasut;
  const r = await db.invoiceRequest.findUnique({ where: { id: requestId } });
  if (!r?.trackableJobId || r.status !== "SENDING") return { skipped: true };
  const job = single(await client.get<{ status?: string; errors?: string[] }>(`trackable_jobs/${r.trackableJobId}`, { jobId: opts.jobId }));
  if (job.attributes.status === "done") {
    const inv = single(await client.get<InvoiceAttrs>(`sales_invoices/${r.parasutInvoiceId}`, { jobId: opts.jobId }));
    await db.invoiceRequest.update({ where: { id: r.id }, data: { status: "SENT", invoiceNo: inv.attributes.invoice_no ?? r.invoiceNo, error: null } });
    await resolveSyncErrors("invoice_request", r.id);
    return { status: "SENT" };
  }
  if (job.attributes.status === "error") {
    await fail(r.id, JOB_TRACK_INVOICE, new Error(`Resmileştirme hatası: ${(job.attributes.errors ?? []).join("; ") || "bilinmiyor"}`));
    await db.invoiceRequest.update({ where: { id: r.id }, data: { status: "CREATED" } }); // tekrar Gönder'e basılabilir
    return { status: "ERROR" };
  }
  throw new ParasutError("Resmileştirme sürüyor", undefined, undefined, true);
}

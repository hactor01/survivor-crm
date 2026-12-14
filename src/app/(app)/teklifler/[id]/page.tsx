import Link from "next/link";
import { notFound } from "next/navigation";
import { SyncBadge } from "@/components/badges";
import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { calcTotals } from "@/lib/quotes/calc";
import { getQuote } from "@/lib/quotes/service";
import { archiveQuoteAction, deleteQuoteAction, markSentAction, newRevisionAction, outcomeAction } from "../actions";
import { QuoteStatusBadge } from "../status-badge";
import { DeleteQuoteButton } from "./delete-button";
import { invoiceQuoteAction } from "../../faturalar/actions";
import { InvoicePanel } from "../../faturalar/invoice-panel";
import { getInvoiceSettings } from "@/lib/invoices/service";
import { todayIso } from "@/lib/contracts/expire";

const INFO: Record<string, string> = {
  gonderildi: "Teklif gönderildi olarak işaretlendi; bu sürüm donduruldu. Paraşüt'e yazma kapalı olduğu için Paraşüt'e kopyalanmadı.",
  "gonderildi-parasut": "Teklif gönderildi olarak işaretlendi; bu sürüm donduruldu ve Paraşüt'e kopyalanmak üzere kuyruğa alındı.",
};

export default async function QuoteDetail(props: PageProps<"/teklifler/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const q = await getQuote(user, id);
  if (!q) notFound();

  const canWrite = can(user, "quotes.write") && !q.invoicedAt && !q.archivedAt;
  const canDelete = can(user, "quotes.delete") && !q.invoicedAt;
  const totals = calcTotals(
    q.items.map((i) => ({
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      vatRate: Number(i.vatRate),
      discountType: i.discountType,
      discountValue: i.discountValue != null ? Number(i.discountValue) : null,
    })),
  );
  const history = can(user, "audit.read")
    ? await db.auditLog.findMany({ where: { entity: "quote", entityId: q.id }, orderBy: { createdAt: "desc" }, take: 15 })
    : [];
  const money = (v: { toString(): string } | number | null) => formatMoney(v, q.currency);
  const [invoiceReq, invSettings] = await Promise.all([db.invoiceRequest.findUnique({ where: { quoteId: q.id } }), getInvoiceSettings()]);
  const today = todayIso();
  const due = new Date(`${today}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + 30);

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${q.number}${q.currentRevision > 1 ? ` · R${q.currentRevision}` : ""}`}
        description={`${q.customer.title} · ${q.title}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a className="btn-secondary" href={`/teklifler/${q.id}/pdf`} target="_blank" rel="noopener">PDF</a>
            {canWrite && q.status === "DRAFT" && <Link className="btn" href={`/teklifler/${q.id}/duzenle`}>Düzenle</Link>}
          </div>
        }
      />
      {typeof sp.bilgi === "string" && <Notice tone="ok">{INFO[sp.bilgi] ?? sp.bilgi}</Notice>}
      {typeof sp.hata === "string" && <Notice tone="error">{sp.hata}</Notice>}
      {q.archivedAt && <Notice tone="warn">Bu teklif arşivde ({formatDate(q.archivedAt)}).</Notice>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <QuoteStatusBadge status={q.status} invoiced={!!q.invoicedAt} />
            <span className="text-sm text-muted-foreground">
              Tarih {formatDate(q.issueDate)} · Geçerlilik {formatDate(q.validUntil)} · Sorumlu {q.owner?.name ?? "—"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Açıklama</th>
                  <th className="text-right">Miktar</th>
                  <th className="text-right">Birim fiyat</th>
                  <th className="text-right">İskonto</th>
                  <th className="text-right">KDV</th>
                  <th className="text-right">Tutar</th>
                </tr>
              </thead>
              <tbody>
                {q.items.map((i) => (
                  <tr key={i.id}>
                    <td>{i.position}</td>
                    <td>
                      {i.description}
                      {i.product?.code && <span className="ml-1 font-mono text-xs text-muted-foreground">{i.product.code}</span>}
                    </td>
                    <td className="whitespace-nowrap text-right">{Number(i.quantity).toLocaleString("tr-TR")} {i.unit}</td>
                    <td className="whitespace-nowrap text-right">{money(i.unitPrice)}</td>
                    <td className="whitespace-nowrap text-right">
                      {i.discountType === "PERCENT" ? `%${Number(i.discountValue)}` : i.discountType === "AMOUNT" ? money(i.discountValue) : "—"}
                    </td>
                    <td className="text-right">%{Number(i.vatRate)}</td>
                    <td className="whitespace-nowrap text-right">{money(i.lineNet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Ara toplam</dt><dd className="text-right">{money(totals.grossTotal)}</dd>
            {totals.discountTotal > 0 && (<><dt className="text-muted-foreground">İskonto</dt><dd className="text-right">−{money(totals.discountTotal)}</dd></>)}
            {totals.vatBreakdown.map((b) => (
              <span key={b.rate} className="contents"><dt className="text-muted-foreground">KDV %{b.rate}</dt><dd className="text-right">{money(b.vat)}</dd></span>
            ))}
            <dt className="font-semibold">Genel toplam</dt><dd className="text-right font-semibold">{money(q.grandTotal)}</dd>
            {q.currency !== "TRL" && q.exchangeRate && (
              <>
                <dt className="text-muted-foreground">Kur</dt><dd className="text-right text-muted-foreground">{Number(q.exchangeRate).toLocaleString("tr-TR", { maximumFractionDigits: 4 })}</dd>
                <dt className="text-muted-foreground">TL karşılığı</dt><dd className="text-right text-muted-foreground">{formatMoney(Number(q.grandTotal) * Number(q.exchangeRate))}</dd>
              </>
            )}
          </dl>
          {q.notes && <div className="mt-4 whitespace-pre-wrap rounded bg-muted/50 p-3 text-sm">{q.notes}</div>}
          {q.internalNotes && <p className="mt-2 text-xs text-muted-foreground">İç not: {q.internalNotes}</p>}
        </section>

        <div className="space-y-4">
          <section className="card space-y-3">
            <h2 className="font-semibold">İşlemler</h2>
            {canWrite && q.status === "DRAFT" && (
              <form action={markSentAction.bind(null, q.id)}>
                <ConfirmSubmit className="btn w-full" message="Teklif gönderildi olarak işaretlensin mi? Bu sürüm dondurulur ve Paraşüt'e kopyalanır (yazma açıksa).">
                  Gönderildi olarak işaretle
                </ConfirmSubmit>
              </form>
            )}
            {canWrite && q.status === "SENT" && (
              <>
                <form action={outcomeAction.bind(null, q.id, "ACCEPTED")} className="flex gap-2">
                  <input name="note" className="input" placeholder="Kabul eden (isteğe bağlı)" />
                  <SubmitButton className="btn whitespace-nowrap">Kabul edildi</SubmitButton>
                </form>
                <form action={outcomeAction.bind(null, q.id, "REJECTED")} className="flex gap-2">
                  <input name="note" className="input" placeholder="Red nedeni (isteğe bağlı)" />
                  <SubmitButton className="btn-secondary whitespace-nowrap">Reddedildi</SubmitButton>
                </form>
              </>
            )}
            {canWrite && q.status !== "DRAFT" && (
              <form action={newRevisionAction.bind(null, q.id)}>
                <ConfirmSubmit className="btn-secondary w-full" message={`Revizyon ${q.currentRevision + 1} açılsın mı? Önceki sürüm kayıtlı kalır.`}>
                  Yeni revizyon aç
                </ConfirmSubmit>
              </form>
            )}
            {q.status === "ACCEPTED" && can(user, "contracts.write") && (
              <Link className="btn-secondary w-full text-center" href={`/sozlesmeler/yeni?teklif=${q.id}`}>Sözleşme hazırla</Link>
            )}
            {!invoiceReq && !q.invoicedAt && !q.archivedAt && (q.status === "SENT" || q.status === "ACCEPTED") && can(user, "invoices.create") && (
              <form action={invoiceQuoteAction.bind(null, q.id)} className="space-y-2 rounded border border-border p-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs">Fatura tarihi<input type="date" name="issueDate" defaultValue={today} className="input" /></label>
                  <label className="text-xs">Vade<input type="date" name="dueDate" defaultValue={due.toISOString().slice(0, 10)} className="input" /></label>
                </div>
                <ConfirmSubmit
                  className="btn w-full"
                  message={`Paraşüt'te bu teklife bağlı satış faturası oluşturulacak (${q.number}). Fatura e-Fatura/e-Arşiv olarak henüz gönderilmez. Devam edilsin mi?`}
                >
                  Faturala
                </ConfirmSubmit>
              </form>
            )}
            {can(user, "quotes.write") && (
              <form action={archiveQuoteAction.bind(null, q.id, !q.archivedAt)}>
                <SubmitButton className="btn-secondary w-full">{q.archivedAt ? "Arşivden çıkar" : "Arşivle"}</SubmitButton>
              </form>
            )}
            {canDelete && (
              <form action={deleteQuoteAction.bind(null, q.id)}>
                <DeleteQuoteButton number={q.number} hasParasutCopy={!!q.parasutSalesOfferId} />
              </form>
            )}
            {q.invoicedAt && <p className="text-xs text-muted-foreground">Faturalanmış teklif silinemez, yalnızca arşivlenebilir.</p>}
          </section>

          {invoiceReq && (
            <section className="card space-y-2">
              <h2 className="font-semibold">Fatura</h2>
              <InvoicePanel r={invoiceReq} user={user} back={`/teklifler/${q.id}`} sendEnabled={invSettings.sendEnabled} />
            </section>
          )}

          <section className="card space-y-2 text-sm">
            <h2 className="font-semibold">Paraşüt</h2>
            <SyncBadge status={q.syncStatus} />
            <p>Paraşüt kaydı: {q.parasutSalesOfferId ? `#${q.parasutSalesOfferId}` : "—"}</p>
            <p className="text-xs text-muted-foreground">Paraşüt&apos;teki teklif numarasını Paraşüt kendisi verir; CRM numarası (TKL) Paraşüt&apos;e yazılmaz.</p>
            <p>Son senkron: {q.lastSyncedAt ? formatDateTime(q.lastSyncedAt) : "—"}</p>
            {q.lastSyncError && <p className="text-xs text-red-700">{q.lastSyncError}</p>}
            {!env().PARASUT_WRITES_ENABLED && <p className="text-xs text-amber-700">Paraşüt&apos;e yazma kapalı: teklif Paraşüt&apos;e kopyalanmaz.</p>}
          </section>

          <section className="card space-y-2 text-sm">
            <h2 className="font-semibold">Müşteri</h2>
            <Link className="link" href={`/musteriler/${q.customer.id}`}>{q.customer.title}</Link>
            <p className="text-muted-foreground">{[q.customer.taxOffice, q.customer.taxNumber].filter(Boolean).join(" · ") || "—"}</p>
          </section>

          {q.revisions.length > 0 && (
            <section className="card space-y-2 text-sm">
              <h2 className="font-semibold">Gönderilen sürümler</h2>
              {q.revisions.map((r) => (
                <div key={r.id} className="flex justify-between">
                  <span>Revizyon {r.revision} · {formatDateTime(r.createdAt)}</span>
                  <a className="link" href={`/teklifler/${q.id}/pdf?rev=${r.revision}`} target="_blank" rel="noopener">PDF</a>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>

      {history.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Son değişiklikler</h2>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {history.map((h) => (
              <li key={String(h.id)}>{formatDateTime(h.createdAt)} · <code>{h.action}</code></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

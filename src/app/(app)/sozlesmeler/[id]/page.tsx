import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/badges";
import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { PERIOD_LABELS } from "@/lib/contracts/schedule";
import { contractFiles, getContract, todayIso } from "@/lib/contracts/service";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { archiveContractAction, transitionAction, uploadContractFileAction } from "../actions";
import { ContractStatusBadge } from "../status-badge";
import { invoiceInstallmentAction } from "../../faturalar/actions";
import { InvoicePanel } from "../../faturalar/invoice-panel";
import { getInvoiceSettings } from "@/lib/invoices/service";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1 text-sm">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="col-span-2">{children || "—"}</dd>
    </div>
  );
}

const INST: Record<string, [string, "zinc" | "green" | "red"]> = { PLANNED: ["Planlandı", "zinc"], INVOICED: ["Faturalandı", "green"], CANCELLED: ["İptal", "red"] };

export default async function ContractDetail(props: PageProps<"/sozlesmeler/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const c = await getContract(user, id);
  if (!c) notFound();
  const files = await contractFiles(c.id);
  const [reqs, invSettings] = await Promise.all([
    db.invoiceRequest.findMany({ where: { installmentId: { in: c.installments.map((i) => i.id) } } }),
    getInvoiceSettings(),
  ]);
  const reqOf = new Map(reqs.map((r) => [r.installmentId, r]));
  const canInvoice = can(user, "invoices.create") && c.status === "SIGNED" && c.counterparty === "CUSTOMER" && !c.archivedAt;
  const canWrite = can(user, "contracts.write") && !c.archivedAt;
  const history = can(user, "audit.read")
    ? await db.auditLog.findMany({ where: { entity: "contract", entityId: c.id }, orderBy: { createdAt: "desc" }, take: 15 })
    : [];
  const today = todayIso();
  const daysLeft = c.endDate ? Math.round((c.endDate.getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000) : null;
  const missing = /\[eksik: /.test(c.body);

  return (
    <div className="space-y-4">
      <PageHeader
        title={c.number}
        description={`${c.type.name} · ${c.customer?.title ?? c.employee?.name ?? ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a className="btn-secondary" href={`/sozlesmeler/${c.id}/pdf`} target="_blank" rel="noopener">PDF</a>
            {canWrite && c.status === "DRAFT" && <Link className="btn" href={`/sozlesmeler/${c.id}/duzenle`}>Düzenle</Link>}
          </div>
        }
      />
      {typeof sp.hata === "string" && <Notice tone="error">{sp.hata}</Notice>}
      {typeof sp.bilgi === "string" && <Notice tone="ok">{sp.bilgi}</Notice>}
      {c.status === "SIGNED" && daysLeft !== null && daysLeft <= c.noticeDays && (
        <Notice tone="warn">
          {daysLeft >= 0 ? `Sözleşmenin bitmesine ${daysLeft} gün kaldı.` : `Sözleşmenin bitiş tarihi ${-daysLeft} gün önce geçti.`}
          {c.autoRenew ? " Otomatik yenilenir olarak işaretli." : " Yenileme için yeni sözleşme hazırlayın."}
        </Notice>
      )}
      {c.status === "DRAFT" && missing && <Notice tone="warn">Metinde doldurulmamış alanlar var ([eksik: …]). Düzenle ekranından tamamlayın.</Notice>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="mb-2 flex items-center gap-2"><ContractStatusBadge status={c.status} /><span className="text-sm text-zinc-500">{c.title}</span></div>
          <dl>
            <Row label="Karşı taraf">
              {c.customer ? <Link className="text-sky-700 underline" href={`/musteriler/${c.customer.id}`}>{c.customer.title}</Link> : c.employee ? `${c.employee.name} (çalışan)` : null}
            </Row>
            <Row label="İlgili teklif">{c.quote && <Link className="text-sky-700 underline" href={`/teklifler/${c.quote.id}`}>{c.quote.number} · {c.quote.title}</Link>}</Row>
            <Row label="Süre">{`${formatDate(c.startDate)} – ${formatDate(c.endDate)}${c.autoRenew ? " · otomatik yenilenir" : ""}`}</Row>
            <Row label="Tutar">{c.amount != null ? `${formatMoney(c.amount, c.currency)} + KDV %${Number(c.vatRate)} · ${PERIOD_LABELS[c.billingPeriod]}` : null}</Row>
            <Row label="İmza tarihi">{c.signedAt ? formatDate(c.signedAt) : null}</Row>
            {c.terminatedAt && <Row label="Fesih">{`${formatDate(c.terminatedAt)}${c.terminationReason ? ` · ${c.terminationReason}` : ""}`}</Row>}
            <Row label="Şablon">{c.template ? `${c.template.name} (sürüm ${c.templateVersion ?? c.template.version})` : "Şablonsuz"}</Row>
            <Row label="Sorumlu">{c.owner?.name}</Row>
          </dl>
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium">Sözleşme metni</summary>
            <pre className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded bg-zinc-50 p-3 text-xs">{c.body || "Metin henüz yok."}</pre>
          </details>
        </section>

        <div className="space-y-4">
          {canWrite && (
            <section className="card space-y-3">
              <h2 className="font-semibold">İşlemler</h2>
              {c.status === "DRAFT" && (
                <form action={transitionAction.bind(null, c.id, "SEND")}>
                  <ConfirmSubmit className="btn w-full" message="Sözleşme imzaya gönderildi olarak işaretlensin mi? Metin artık değiştirilemez.">İmzaya gönderildi</ConfirmSubmit>
                </form>
              )}
              {c.status === "SENT" && (
                <form action={transitionAction.bind(null, c.id, "BACK_TO_DRAFT")}>
                  <SubmitButton className="btn-secondary w-full">Taslağa geri al</SubmitButton>
                </form>
              )}
              {(c.status === "SENT" || c.status === "DRAFT") && (
                <form action={transitionAction.bind(null, c.id, "SIGN")} className="flex gap-2">
                  <input type="date" name="date" defaultValue={today} className="input" aria-label="İmza tarihi" />
                  <ConfirmSubmit className="btn whitespace-nowrap" message="Sözleşme imzalandı olarak işaretlensin mi?">İmzalandı</ConfirmSubmit>
                </form>
              )}
              {c.status === "SIGNED" && (
                <>
                  <form action={transitionAction.bind(null, c.id, "TERMINATE")} className="space-y-2">
                    <div className="flex gap-2">
                      <input type="date" name="date" defaultValue={today} className="input" aria-label="Fesih tarihi" />
                      <ConfirmSubmit className="btn-danger whitespace-nowrap" message="Sözleşme feshedilsin mi? Fesih tarihinden sonraki faturalanmamış taksitler iptal edilir.">Feshet</ConfirmSubmit>
                    </div>
                    <input name="reason" className="input" placeholder="Fesih nedeni" />
                  </form>
                  <form action={transitionAction.bind(null, c.id, "EXPIRE")}>
                    <ConfirmSubmit message="Sözleşme sona erdi olarak işaretlensin mi?">Süresi doldu</ConfirmSubmit>
                  </form>
                </>
              )}
              <form action={archiveContractAction.bind(null, c.id, !c.archivedAt)}>
                <SubmitButton className="btn-secondary w-full">{c.archivedAt ? "Arşivden çıkar" : "Arşivle"}</SubmitButton>
              </form>
            </section>
          )}

          <section className="card space-y-2 text-sm">
            <h2 className="font-semibold">Belgeler</h2>
            {files.length === 0 && <p className="text-zinc-500">Henüz belge yok.</p>}
            {files.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2">
                <a className="truncate text-sky-700 underline" href={`/dosyalar/${f.id}`} target="_blank" rel="noopener">{f.name}</a>
                <span className="whitespace-nowrap text-xs text-zinc-500">{f.kind === "signed" ? "İmzalı · " : ""}{formatDate(f.createdAt)}</span>
              </div>
            ))}
            {can(user, "contracts.write") && (
              <form action={uploadContractFileAction.bind(null, c.id)} className="space-y-2 border-t border-zinc-200 pt-2">
                <input type="file" name="file" accept="application/pdf,image/png,image/jpeg,.docx" className="text-xs" required />
                <div className="flex items-center gap-2">
                  <select name="kind" className="input" defaultValue="signed">
                    <option value="signed">İmzalı sözleşme</option>
                    <option value="attachment">Ek belge</option>
                  </select>
                  <SubmitButton className="btn-secondary" pendingText="Yükleniyor…">Yükle</SubmitButton>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>

      {c.installments.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <h2 className="p-4 font-semibold">Ödeme planı</h2>
          <table className="table">
            <thead><tr><th>Vade</th><th>Açıklama</th><th className="text-right">Tutar (KDV hariç)</th><th className="text-right">KDV</th><th>Durum</th><th>Fatura</th></tr></thead>
            <tbody>
              {c.installments.map((i) => (
                <tr key={i.id}>
                  <td className="whitespace-nowrap">{formatDate(i.dueDate)}</td>
                  <td>{i.description}</td>
                  <td className="whitespace-nowrap text-right">{formatMoney(i.amount, i.currency)}</td>
                  <td className="text-right">%{Number(i.vatRate)}</td>
                  <td><Badge tone={INST[i.status][1]}>{INST[i.status][0]}</Badge></td>
                  <td className="min-w-56">
                    {reqOf.get(i.id) ? (
                      <InvoicePanel r={reqOf.get(i.id)!} user={user} back={`/sozlesmeler/${c.id}`} sendEnabled={invSettings.sendEnabled} />
                    ) : canInvoice && i.status === "PLANNED" ? (
                      <form action={invoiceInstallmentAction.bind(null, c.id, i.id)} className="flex gap-1">
                        <input type="date" name="issueDate" defaultValue={today} className="input w-36" aria-label="Fatura tarihi" />
                        <ConfirmSubmit className="btn-secondary" message={`${i.description} için Paraşüt'te satış faturası oluşturulsun mu?`}>Faturala</ConfirmSubmit>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-4 text-xs text-zinc-500">Faturala, Paraşüt&apos;te satış faturası oluşturur; Gönder, faturayı e-Fatura / e-Arşiv olarak resmileştirir.</p>
        </section>
      )}

      {history.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Son değişiklikler</h2>
          <ul className="space-y-1 text-xs text-zinc-600">
            {history.map((h) => <li key={String(h.id)}>{formatDateTime(h.createdAt)} · <code>{h.action}</code></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

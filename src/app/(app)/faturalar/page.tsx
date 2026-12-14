import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { formatDate, formatMoney } from "@/lib/format";
import { getInvoiceSettings, INVOICE_STATUS_LABELS, listInvoiceRequests } from "@/lib/invoices/service";
import { InvoicePanel } from "./invoice-panel";

export default async function InvoicesPage(props: PageProps<"/faturalar">) {
  const user = await requireUser();
  if (!can(user, "invoices.create") && !can(user, "invoices.send") && !can(user, "quotes.read.all")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const status = typeof sp.durum === "string" ? sp.durum : "";
  const page = Number(sp.sayfa ?? 1) || 1;
  const [{ items, total }, settings] = await Promise.all([listInvoiceRequests(user, { status, page }), getInvoiceSettings()]);
  return (
    <div>
      <PageHeader title="Faturalar" description={`CRM'den Paraşüt'e aktarılan faturalar · ${total} kayıt. Paraşüt'teki tüm faturaların listesi 6. adımda gelecek.`} />
      {typeof sp.hata === "string" && <Notice tone="error">{sp.hata}</Notice>}
      {typeof sp.bilgi === "string" && <Notice tone="ok">{sp.bilgi}</Notice>}
      <form className="mb-4 flex gap-2">
        <select name="durum" defaultValue={status} className="input w-56">
          <option value="">Tüm durumlar</option>
          {Object.entries(INVOICE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn-secondary">Filtrele</button>
      </form>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((r) => (
          <div key={r.id} className="card space-y-2">
            {r.quote ? (
              <Link href={`/teklifler/${r.quote.id}`} className="font-medium hover:underline">
                {r.quote.customer.title}
                <div className="text-xs font-normal text-muted-foreground">{r.quote.number} · {r.quote.title} · {formatMoney(r.quote.grandTotal, r.quote.currency)}</div>
              </Link>
            ) : r.installment ? (
              <Link href={`/sozlesmeler/${r.installment.contract.id}`} className="font-medium hover:underline">
                {r.installment.contract.customer?.title}
                <div className="text-xs font-normal text-muted-foreground">
                  {r.installment.contract.number} · {r.installment.description} · {formatMoney(r.installment.amount, r.installment.currency)} + KDV · vade {formatDate(r.installment.dueDate)}
                </div>
              </Link>
            ) : null}
            <InvoicePanel r={r} user={user} back="/faturalar" sendEnabled={settings.sendEnabled} />
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">Henüz fatura talebi yok.</p>}
      </div>
    </div>
  );
}

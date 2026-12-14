import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { formatDate, formatMoney } from "@/lib/format";
import { listQuotes, STATUS_LABELS } from "@/lib/quotes/service";
import { QuoteStatusBadge } from "./status-badge";

export default async function QuotesPage(props: PageProps<"/teklifler">) {
  const user = await requireUser();
  if (!can(user, "quotes.read.all") && !can(user, "quotes.read.own")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = typeof sp.durum === "string" ? sp.durum : "";
  const archived = sp.arsiv === "1";
  const page = Number(sp.sayfa ?? 1) || 1;
  const { items, total, totalPages } = await listQuotes(user, { q, status, page, archived });
  const href = (p: number) =>
    `/teklifler?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { durum: status } : {}), ...(archived ? { arsiv: "1" } : {}), sayfa: String(p) })}`;

  return (
    <div>
      <PageHeader
        title="Teklifler"
        description={`${total} kayıt${can(user, "quotes.read.all") ? "" : " · yalnızca kendi teklifleriniz"}`}
        actions={can(user, "quotes.write") ? <Link href="/teklifler/yeni" className="btn">Yeni teklif</Link> : null}
      />
      {sp.silindi && <Notice tone="ok">Teklif silindi.</Notice>}
      <form className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="Numara, başlık veya müşteri ara" />
        <select name="durum" defaultValue={status} className="input w-40">
          <option value="">Tüm durumlar</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {archived && <input type="hidden" name="arsiv" value="1" />}
        <button className="btn-secondary">Ara</button>
        <Link href={archived ? "/teklifler" : "/teklifler?arsiv=1"} className="btn-secondary">{archived ? "Aktif teklifler" : "Arşiv"}</Link>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Numara</th>
              <th>Müşteri / başlık</th>
              <th>Tarih</th>
              <th>Geçerlilik</th>
              <th className="text-right">Genel toplam</th>
              <th>Durum</th>
              <th>Sorumlu</th>
            </tr>
          </thead>
          <tbody>
            {items.map((x) => (
              <tr key={x.id} className="hover:bg-muted/50">
                <td className="whitespace-nowrap font-mono text-xs">
                  <Link href={`/teklifler/${x.id}`} className="hover:underline">{x.number}</Link>
                  {x.currentRevision > 1 && <span className="ml-1 text-muted-foreground">R{x.currentRevision}</span>}
                </td>
                <td>
                  <Link href={`/teklifler/${x.id}`} className="font-medium hover:underline">{x.customer.title}</Link>
                  <div className="text-xs text-muted-foreground">{x.title}</div>
                </td>
                <td className="whitespace-nowrap">{formatDate(x.issueDate)}</td>
                <td className="whitespace-nowrap">{formatDate(x.validUntil)}</td>
                <td className="whitespace-nowrap text-right">{formatMoney(x.grandTotal, x.currency)}</td>
                <td><QuoteStatusBadge status={x.status} invoiced={!!x.invoicedAt} /></td>
                <td>{x.owner?.name ?? "—"}</td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={7} className="text-muted-foreground">Teklif yok.</td></tr>}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="mt-4 flex items-center gap-2 text-sm">
          {page > 1 && <Link className="btn-secondary" href={href(page - 1)}>Önceki</Link>}
          <span>{page} / {totalPages}</span>
          {page < totalPages && <Link className="btn-secondary" href={href(page + 1)}>Sonraki</Link>}
        </div>
      )}
    </div>
  );
}

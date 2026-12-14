import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { canSeeContracts, CONTRACT_STATUS_LABELS, listContracts } from "@/lib/contracts/service";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { PERIOD_LABELS } from "@/lib/contracts/schedule";
import { ContractStatusBadge } from "./status-badge";

export default async function ContractsPage(props: PageProps<"/sozlesmeler">) {
  const user = await requireUser();
  if (!canSeeContracts(user)) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = typeof sp.durum === "string" ? sp.durum : "";
  const typeId = typeof sp.tur === "string" ? sp.tur : "";
  const expiring = sp.bitecek === "1";
  const archived = sp.arsiv === "1";
  const page = Number(sp.sayfa ?? 1) || 1;
  const [{ items, total, totalPages }, types] = await Promise.all([
    listContracts(user, { q, status, typeId, expiring, archived, page }),
    db.contractType.findMany({ orderBy: { name: "asc" } }),
  ]);
  const href = (p: number) =>
    `/sozlesmeler?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { durum: status } : {}), ...(typeId ? { tur: typeId } : {}), ...(expiring ? { bitecek: "1" } : {}), ...(archived ? { arsiv: "1" } : {}), sayfa: String(p) })}`;

  return (
    <div>
      <PageHeader
        title="Sözleşmeler"
        description={`${total} kayıt`}
        actions={
          <>
            {can(user, "contracts.templates") && <Link href="/ayarlar/sozlesme-sablonlari" className="btn-secondary">Şablonlar</Link>}
            {can(user, "contracts.write") && <Link href="/sozlesmeler/yeni" className="btn">Yeni sözleşme</Link>}
          </>
        }
      />
      {sp.yetki && <Notice tone="error">Bu işlem için yetkiniz yok.</Notice>}
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <Link href="/sozlesmeler" className={!expiring && !archived ? "btn" : "btn-secondary"}>Tümü</Link>
        <Link href="/sozlesmeler?bitecek=1" className={expiring ? "btn" : "btn-secondary"}>90 gün içinde bitecekler</Link>
        <Link href="/sozlesmeler?arsiv=1" className={archived ? "btn" : "btn-secondary"}>Arşiv</Link>
      </div>
      <form className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" name="q" defaultValue={q} placeholder="Numara, başlık, müşteri veya çalışan" />
        <select name="tur" defaultValue={typeId} className="input w-56">
          <option value="">Tüm türler</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select name="durum" defaultValue={status} className="input w-44">
          <option value="">Tüm durumlar</option>
          {Object.entries(CONTRACT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {expiring && <input type="hidden" name="bitecek" value="1" />}
        {archived && <input type="hidden" name="arsiv" value="1" />}
        <button className="btn-secondary">Ara</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Numara</th>
              <th>Karşı taraf / başlık</th>
              <th>Tür</th>
              <th>Başlangıç</th>
              <th>Bitiş</th>
              <th className="text-right">Tutar</th>
              <th>Durum</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id} className="hover:bg-muted/50">
                <td className="whitespace-nowrap font-mono text-xs"><Link href={`/sozlesmeler/${c.id}`} className="hover:underline">{c.number}</Link></td>
                <td>
                  <Link href={`/sozlesmeler/${c.id}`} className="font-medium hover:underline">{c.customer?.title ?? c.employee?.name ?? "—"}</Link>
                  <div className="text-xs text-muted-foreground">{c.title}</div>
                </td>
                <td className="text-sm">{c.type.name}</td>
                <td className="whitespace-nowrap">{formatDate(c.startDate)}</td>
                <td className="whitespace-nowrap">{formatDate(c.endDate)}{c.autoRenew && <span className="ml-1 text-xs text-muted-foreground">(oto.)</span>}</td>
                <td className="whitespace-nowrap text-right">
                  {c.amount != null ? <>{formatMoney(c.amount, c.currency)} <span className="text-xs text-muted-foreground">{PERIOD_LABELS[c.billingPeriod].toLocaleLowerCase("tr")}</span></> : "—"}
                </td>
                <td><ContractStatusBadge status={c.status} /></td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={7} className="text-muted-foreground">Sözleşme yok.</td></tr>}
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

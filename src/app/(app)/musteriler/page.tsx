import Link from "next/link";
import { SyncBadge } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { listCustomers } from "@/lib/customers/service";
import { formatMoney } from "@/lib/format";

export default async function CustomersPage(props: PageProps<"/musteriler">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const archived = sp.arsiv === "1";
  const page = Number(sp.sayfa ?? 1) || 1;
  const { items, total, totalPages } = await listCustomers(user, { q, page, archived });
  const showBalance = can(user, "customers.finance.read");

  const pageHref = (p: number) => `/musteriler?${new URLSearchParams({ ...(q ? { q } : {}), ...(archived ? { arsiv: "1" } : {}), sayfa: String(p) })}`;

  return (
    <div>
      <PageHeader
        title="Müşteriler"
        description={`${total} kayıt${can(user, "customers.read.all") ? "" : " · yalnızca sorumlu olduğunuz müşteriler"}`}
        actions={can(user, "customers.write") ? <Link href="/musteriler/yeni" className="btn">Yeni müşteri</Link> : null}
      />
      <form className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-sm" name="q" defaultValue={q} placeholder="Unvan, VKN, e-posta veya yetkili ara" />
        {archived && <input type="hidden" name="arsiv" value="1" />}
        <button className="btn-secondary">Ara</button>
        <Link href={archived ? "/musteriler" : "/musteriler?arsiv=1"} className="btn-secondary">
          {archived ? "Aktif müşteriler" : "Arşiv"}
        </Link>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Unvan</th>
              <th>VKN / TCKN</th>
              <th>İl</th>
              <th>Sorumlu</th>
              {showBalance && <th className="text-right">Paraşüt bakiyesi</th>}
              <th>Paraşüt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id} className="hover:bg-muted/50">
                <td>
                  <Link href={`/musteriler/${c.id}`} className="font-medium hover:underline">{c.title}</Link>
                  {c.shortName && <span className="ml-2 text-xs text-muted-foreground">{c.shortName}</span>}
                </td>
                <td className="font-mono text-xs">{c.taxNumber ?? "—"}</td>
                <td>{c.city ?? "—"}</td>
                <td>{c.owner?.name ?? "—"}</td>
                {showBalance && <td className="text-right">{formatMoney(c.balanceTrl)}</td>}
                <td><SyncBadge status={c.syncStatus} /></td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted-foreground">Kayıt bulunamadı.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="mt-4 flex items-center gap-2 text-sm">
          {page > 1 && <Link className="btn-secondary" href={pageHref(page - 1)}>Önceki</Link>}
          <span className="text-muted-foreground">Sayfa {page} / {totalPages}</span>
          {page < totalPages && <Link className="btn-secondary" href={pageHref(page + 1)}>Sonraki</Link>}
        </div>
      )}
    </div>
  );
}

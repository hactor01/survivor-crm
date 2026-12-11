import Link from "next/link";
import { Notice, PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { visibilityFilter } from "@/lib/customers/service";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDate, formatDateTime } from "@/lib/format";
import { canSeeContracts, expiringContracts } from "@/lib/contracts/service";
import { quoteVisibility } from "@/lib/quotes/service";
import { getConnection } from "@/lib/parasut/tokens";

export default async function Dashboard(props: PageProps<"/">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const canSeeCustomers = can(user, "customers.read.all") || can(user, "customers.read.own");
  const canSeeQuotes = can(user, "quotes.read.all") || can(user, "quotes.read.own");
  const [openQuotes, expiring] = await Promise.all([
    canSeeQuotes ? db.quote.count({ where: { AND: [quoteVisibility(user), { archivedAt: null, status: { in: ["DRAFT", "SENT"] } }] } }) : 0,
    canSeeContracts(user) ? expiringContracts(user) : [],
  ]);
  const [customerCount, errorCount, conn] = await Promise.all([
    canSeeCustomers ? db.customer.count({ where: { AND: [visibilityFilter(user), { archivedAt: null }] } }) : 0,
    can(user, "sync_errors.manage") ? db.syncError.count({ where: { resolvedAt: null } }) : 0,
    getConnection(),
  ]);

  return (
    <div>
      <PageHeader title={`Merhaba, ${user.name}`} description="Genel durum. Ayrıntılı satış ve fatura panosu 6. adımda gelecek." />
      {sp.yetki === "yok" && <Notice tone="warn">Bu sayfayı görme yetkiniz yok.</Notice>}
      <div className="grid gap-4 md:grid-cols-3">
        {canSeeCustomers && (
          <Link href="/musteriler" className="card hover:border-zinc-400">
            <p className="text-sm text-zinc-500">Aktif müşteri</p>
            <p className="mt-1 text-3xl font-semibold">{customerCount}</p>
          </Link>
        )}
        <div className="card">
          <p className="text-sm text-zinc-500">Paraşüt bağlantısı</p>
          <p className="mt-1 text-lg font-semibold">{conn ? "Bağlı" : "Bağlı değil"}</p>
          <p className="mt-1 text-xs text-zinc-500">
            {conn ? `Son yenileme: ${formatDateTime(conn.refreshedAt)}` : "Ayarlar > Paraşüt bağlantısı"}
            {conn && !env().PARASUT_WRITES_ENABLED && " · yazma kapalı"}
          </p>
        </div>
        {canSeeQuotes && (
          <Link href="/teklifler?durum=SENT" className="card hover:border-zinc-400">
            <p className="text-sm text-zinc-500">Açık teklif (taslak + gönderilen)</p>
            <p className="mt-1 text-3xl font-semibold">{openQuotes}</p>
          </Link>
        )}
        {can(user, "sync_errors.manage") && (
          <Link href="/ayarlar/senkron-hatalari" className="card hover:border-zinc-400">
            <p className="text-sm text-zinc-500">Açık senkron hatası</p>
            <p className={`mt-1 text-3xl font-semibold ${errorCount ? "text-red-600" : ""}`}>{errorCount}</p>
          </Link>
        )}
      </div>
      {expiring.length > 0 && (
        <section className="card mt-6">
          <h2 className="mb-2 font-semibold">Bitişi yaklaşan sözleşmeler</h2>
          <ul className="space-y-1 text-sm">
            {expiring.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2">
                <Link href={`/sozlesmeler/${c.id}`} className="text-sky-700 underline">
                  {c.number} · {c.customer?.title ?? c.employee?.name} · {c.title}
                </Link>
                <span className="text-zinc-500">{formatDate(c.endDate)}{c.autoRenew ? " · otomatik yenilenir" : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

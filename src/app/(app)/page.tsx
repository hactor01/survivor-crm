import Link from "next/link";
import { BarList, ColumnChart } from "@/components/charts";
import { Icon, type IconName } from "@/components/icons";
import { Notice } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { visibilityFilter } from "@/lib/customers/service";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { canSeeContracts, contractVisibility, expiringContracts } from "@/lib/contracts/service";
import { quoteVisibility, STATUS_LABELS } from "@/lib/quotes/service";
import { getConnection } from "@/lib/parasut/tokens";

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const tl = (v: number) => formatMoney(v, "TRL");
const short = (v: number) =>
  v >= 1_000_000
    ? `${(v / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} milyon ₺`
    : v >= 10_000
      ? `${Math.round(v / 1000).toLocaleString("tr-TR")} bin ₺`
      : tl(v);
/** Teklif tutarını TL'ye çevirir (dövizli tekliflerde teklifteki kur). */
const inTl = (q: { grandTotal: { toString(): string }; currency: string; exchangeRate: { toString(): string } | null }) =>
  Number(q.grandTotal.toString()) * (q.currency === "TRL" ? 1 : Number(q.exchangeRate?.toString() ?? 0));

function Stat({ href, icon, label, value, sub }: { href?: string; icon: IconName; label: string; value: string; sub?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="line-clamp-2 text-xs font-medium text-muted-foreground md:text-sm">{label}</p>
        <Icon name={icon} className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="mt-2 truncate text-xl font-semibold md:text-2xl tracking-tight tabular-nums text-foreground">{value}</p>
      {sub && <p className="mt-1 truncate text-xs text-muted-foreground">{sub}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 transition-colors hover:bg-muted/40 md:p-5">
      {body}
    </Link>
  ) : (
    <div className="card p-4 md:p-5">{body}</div>
  );
}

export default async function Dashboard(props: PageProps<"/">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const canSeeCustomers = can(user, "customers.read.all") || can(user, "customers.read.own");
  const canSeeQuotes = can(user, "quotes.read.all") || can(user, "quotes.read.own");
  const seesContracts = canSeeContracts(user);

  const now = new Date();
  const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const in30 = new Date(now.getTime() + 30 * 864e5);

  const [customerCount, errorCount, conn, quotes, expiring, upcoming] = await Promise.all([
    canSeeCustomers ? db.customer.count({ where: { AND: [visibilityFilter(user), { archivedAt: null }] } }) : 0,
    can(user, "sync_errors.manage") ? db.syncError.count({ where: { resolvedAt: null } }) : 0,
    getConnection(),
    canSeeQuotes
      ? db.quote.findMany({
          where: { AND: [quoteVisibility(user), { archivedAt: null }] },
          select: { status: true, issueDate: true, acceptedAt: true, grandTotal: true, currency: true, exchangeRate: true },
        })
      : [],
    seesContracts ? expiringContracts(user) : [],
    seesContracts
      ? db.installment.findMany({
          where: { status: "PLANNED", dueDate: { lte: in30 }, contract: { AND: [contractVisibility(user), { status: "SIGNED", counterparty: "CUSTOMER" }] } },
          include: { contract: { select: { id: true, number: true, customer: { select: { title: true } } } } },
          orderBy: { dueDate: "asc" },
          take: 8,
        })
      : [],
  ]);

  const open = quotes.filter((q) => q.status === "DRAFT" || q.status === "SENT");
  const openTotal = open.reduce((s, q) => s + inTl(q), 0);
  const wonThisMonth = quotes.filter((q) => q.status === "ACCEPTED" && q.acceptedAt && q.acceptedAt >= monthStart);
  const decided = quotes.filter((q) => q.status === "ACCEPTED" || q.status === "REJECTED");
  const winRate = decided.length ? Math.round((decided.filter((q) => q.status === "ACCEPTED").length / decided.length) * 100) : null;
  const upcomingTotal = upcoming.reduce((s, i) => s + Number(i.amount.toString()), 0);

  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(sixMonthsAgo.getUTCFullYear(), sixMonthsAgo.getUTCMonth() + i, 1)));
  const monthly = months.map((m) => {
    const inMonth = quotes.filter((q) => q.issueDate.getUTCFullYear() === m.getUTCFullYear() && q.issueDate.getUTCMonth() === m.getUTCMonth());
    const value = inMonth.reduce((s, q) => s + inTl(q), 0);
    const label = `${MONTHS[m.getUTCMonth()]} ${String(m.getUTCFullYear()).slice(2)}`;
    return { label, value, tip: `${label}: ${inMonth.length} teklif · ${tl(value)}` };
  });
  const byStatus = (Object.keys(STATUS_LABELS) as (keyof typeof STATUS_LABELS)[]).map((s) => {
    const n = quotes.filter((q) => q.status === s).length;
    return { label: STATUS_LABELS[s], value: n, tip: `${STATUS_LABELS[s]}: ${n} teklif`, href: `/teklifler?durum=${s}` };
  });

  const hour = Number(new Intl.DateTimeFormat("tr-TR", { hour: "numeric", timeZone: "Europe/Istanbul" }).format(now));
  const greeting = hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{formatDate(now)}</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-foreground">
            {greeting}, {user.name.split(" ")[0]}
          </h1>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <span className={`h-2 w-2 rounded-full ${conn ? "bg-emerald-500" : "bg-zinc-300"}`} aria-hidden />
            Paraşüt {conn ? `bağlı · son yenileme ${formatDateTime(conn.refreshedAt)}` : "bağlı değil"}
            {conn && !env().PARASUT_WRITES_ENABLED && " · yazma kapalı"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(user, "customers.write") && (
            <Link href="/musteriler/yeni" className="btn-secondary">
              <Icon name="plus" /> Müşteri
            </Link>
          )}
          {can(user, "contracts.write") && (
            <Link href="/sozlesmeler/yeni" className="btn-secondary">
              <Icon name="plus" /> Sözleşme
            </Link>
          )}
          {can(user, "quotes.write") && (
            <Link href="/teklifler/yeni" className="btn">
              <Icon name="plus" /> Yeni teklif
            </Link>
          )}
        </div>
      </section>

      {sp.yetki === "yok" && <Notice tone="warn">Bu sayfayı görme yetkiniz yok.</Notice>}
      {errorCount > 0 && (
        <Notice tone="error">
          {errorCount} senkron hatası inceleme bekliyor. <Link href="/ayarlar/senkron-hatalari" className="font-medium underline">Senkron hataları</Link>
        </Notice>
      )}
      {!conn && can(user, "parasut.connect") && (
        <Notice tone="warn">
          Paraşüt bağlantısı kurulmamış. <Link href="/ayarlar/parasut" className="font-medium underline">Paraşüt bağlantısı</Link> sayfasından bağlayın.
        </Notice>
      )}

      {/* Özet kartları */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {canSeeCustomers && <Stat href="/musteriler" icon="users" label="Aktif müşteri" value={customerCount.toLocaleString("tr-TR")} />}
        {canSeeQuotes && (
          <Stat href="/teklifler?durum=SENT" icon="doc" label="Açık teklifler" value={short(openTotal)} sub={`${open.length} teklif (taslak + gönderilen)`} />
        )}
        {canSeeQuotes && (
          <Stat
            href="/teklifler?durum=ACCEPTED"
            icon="trend"
           
            label="Bu ay kazanılan"
            value={short(wonThisMonth.reduce((s, q) => s + inTl(q), 0))}
            sub={winRate === null ? `${wonThisMonth.length} teklif` : `${wonThisMonth.length} teklif · kazanma oranı %${winRate}`}
          />
        )}
        {seesContracts && <Stat icon="calendar" label="30 gün içinde faturalanacak" value={short(upcomingTotal)} sub={`${upcoming.length} taksit`} />}
      </div>

      {/* Grafikler */}
      {canSeeQuotes && (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="card lg:col-span-2">
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold text-foreground">Aylık teklif tutarı</h2>
              <span className="text-xs text-muted-foreground">Son 6 ay · TL (dövizliler teklif kuruyla)</span>
            </div>
            <ColumnChart data={monthly} format={short} />
          </section>
          <section className="card">
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold text-foreground">Teklif durumları</h2>
              <Link href="/teklifler" className="text-xs font-medium text-muted-foreground hover:text-foreground">Tümü</Link>
            </div>
            <BarList data={byStatus} />
          </section>
        </div>
      )}

      {/* Listeler */}
      {seesContracts && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card">
            <h2 className="mb-3 font-semibold text-foreground">Yaklaşan taksitler</h2>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">Önümüzdeki 30 günde faturalanacak taksit yok.</p>
            ) : (
              <ul className="divide-y divide-border">
                {upcoming.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/sozlesmeler/${i.contract.id}`} className="min-w-0">
                      <span className="block truncate font-medium text-foreground hover:underline">{i.contract.customer?.title ?? i.contract.number}</span>
                      <span className="block truncate text-xs text-muted-foreground">{i.contract.number} · {i.description}</span>
                    </Link>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold tabular-nums">{formatMoney(i.amount, i.currency)}</span>
                      <span className={`block text-xs ${i.dueDate < now ? "text-red-600" : "text-muted-foreground"}`}>{formatDate(i.dueDate)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card">
            <h2 className="mb-3 font-semibold text-foreground">Bitişi yaklaşan sözleşmeler</h2>
            {expiring.length === 0 ? (
              <p className="text-sm text-muted-foreground">Yakında biten sözleşme yok.</p>
            ) : (
              <ul className="divide-y divide-border">
                {expiring.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/sozlesmeler/${c.id}`} className="min-w-0">
                      <span className="block truncate font-medium text-foreground hover:underline">{c.customer?.title ?? c.employee?.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{c.number} · {c.title}</span>
                    </Link>
                    <span className="shrink-0 text-right text-xs text-muted-foreground">
                      <span className="block font-medium text-foreground">{formatDate(c.endDate)}</span>
                      {c.autoRenew ? "otomatik yenilenir" : "yenileme yok"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

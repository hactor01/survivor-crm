import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, SyncBadge } from "@/components/badges";
import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { getCustomer } from "@/lib/customers/service";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { archiveAction, deletionRequestAction, syncNowAction } from "../actions";
import { ContactPersonForm } from "../contact-person-form";
import { ContactPersonRow } from "./contact-person-row";

const SYNC_MSG: Record<string, string> = {
  push: "Müşteri Paraşüt'e gönderilmek üzere kuyruğa alındı.",
  pull: "Paraşüt'teki bakiye okunmak üzere kuyruğa alındı.",
  none: "Paraşüt'e yazma kapalı ve müşteri henüz bir cariye bağlı değil; yapılacak bir şey yok.",
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="col-span-2">{children || "—"}</dd>
    </div>
  );
}

export default async function CustomerDetail(props: PageProps<"/musteriler/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const c = await getCustomer(user, id);
  if (!c) notFound();
  const canEdit = can(user, "customers.write") && !c.anonymizedAt;
  const history = can(user, "audit.read")
    ? await db.auditLog.findMany({ where: { entity: "customer", entityId: c.id }, orderBy: { createdAt: "desc" }, take: 10 })
    : [];

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={c.title}
        description={[c.type === "COMPANY" ? "Firma" : "Şahıs", c.archivedAt ? "Arşivde" : null].filter(Boolean).join(" · ")}
        actions={
          <>
            {can(user, "quotes.write") && !c.anonymizedAt && !c.archivedAt && (
              <Link href={`/teklifler/yeni?musteri=${c.id}`} className="btn-secondary">Teklif hazırla</Link>
            )}
            {(can(user, "quotes.read.all") || can(user, "quotes.read.own")) && (
              <Link href={`/teklifler?q=${encodeURIComponent(c.title)}`} className="btn-secondary">Teklifleri</Link>
            )}
            {(can(user, "contracts.read.all") || can(user, "contracts.read.own")) && (
              <Link href={`/sozlesmeler?q=${encodeURIComponent(c.title)}`} className="btn-secondary">Sözleşmeleri</Link>
            )}
            {canEdit && <Link href={`/musteriler/${c.id}/duzenle`} className="btn">Düzenle</Link>}
            {can(user, "customers.archive") && (
              <form action={archiveAction.bind(null, c.id, !c.archivedAt)}>
                <ConfirmSubmit message={c.archivedAt ? "Müşteri arşivden çıkarılsın mı?" : "Müşteri arşivlensin mi? Paraşüt'teki cari etkilenmez."}>
                  {c.archivedAt ? "Arşivden çıkar" : "Arşivle"}
                </ConfirmSubmit>
              </form>
            )}
          </>
        }
      />
      {typeof sp.senkron === "string" && SYNC_MSG[sp.senkron] && <Notice tone="ok">{SYNC_MSG[sp.senkron]}</Notice>}
      {c.anonymizedAt && <Notice tone="warn">Bu müşterinin kişisel verileri {formatDate(c.anonymizedAt)} tarihinde KVKK talebiyle anonimleştirildi.</Notice>}

      <div className="grid gap-4 md:grid-cols-3">
        <section className="card md:col-span-2">
          <h2 className="mb-2 font-semibold">Bilgiler</h2>
          <dl>
            <Row label={c.type === "COMPANY" ? "VKN" : "TCKN"}><span className="font-mono">{c.taxNumber}</span></Row>
            <Row label="Vergi dairesi">{c.taxOffice}</Row>
            <Row label="E-posta">{c.email}</Row>
            <Row label="Telefon">{c.phone}</Row>
            <Row label="Adres">{[c.address, c.district, c.city, c.postalCode, c.country].filter(Boolean).join(", ")}</Row>
            <Row label="Sorumlu">{c.owner?.name}</Row>
            <Row label="Notlar"><span className="whitespace-pre-wrap">{c.notes}</span></Row>
            <Row label="Kayıt tarihi">{formatDate(c.createdAt)}</Row>
          </dl>
        </section>

        <section className="card">
          <h2 className="mb-2 font-semibold">Paraşüt</h2>
          <div className="mb-3"><SyncBadge status={c.syncStatus} /></div>
          <dl>
            <Row label="Cari no">{c.parasutContactId}</Row>
            <Row label="Son senkron">{formatDateTime(c.lastSyncedAt)}</Row>
            {can(user, "customers.finance.read") && (
              <>
                <Row label="Bakiye (TL)">{formatMoney(c.balanceTrl)}</Row>
                {c.balanceUsd && Number(c.balanceUsd) !== 0 && <Row label="Bakiye (USD)">{formatMoney(c.balanceUsd, "USD")}</Row>}
                {c.balanceEur && Number(c.balanceEur) !== 0 && <Row label="Bakiye (EUR)">{formatMoney(c.balanceEur, "EUR")}</Row>}
                <Row label="Bakiye okundu">{formatDateTime(c.balanceFetchedAt)}</Row>
              </>
            )}
          </dl>
          {c.lastSyncError && <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-700">{c.lastSyncError}</p>}
          {!env().PARASUT_WRITES_ENABLED && (
            <p className="mt-2 text-xs text-amber-700">Paraşüt&apos;e yazma kapalı: değişiklikler Paraşüt&apos;e gönderilmez, yalnızca okunur.</p>
          )}
          {(can(user, "parasut.sync") || can(user, "customers.write")) && (
            <form action={syncNowAction.bind(null, c.id)} className="mt-3">
              <SubmitButton className="btn-secondary w-full" pendingText="Kuyruğa alınıyor…">Şimdi senkronize et</SubmitButton>
            </form>
          )}
        </section>
      </div>

      <section className="card mt-4">
        <h2 className="mb-2 font-semibold">Yetkili kişiler</h2>
        <ul className="divide-y divide-border">
          {c.contactPersons.map((p) => (
            <ContactPersonRow key={p.id} customerId={c.id} person={p} canEdit={canEdit} />
          ))}
          {c.contactPersons.length === 0 && <li className="py-3 text-sm text-muted-foreground">Henüz yetkili kişi yok.</li>}
        </ul>
        {canEdit && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-sm font-medium">Yeni yetkili ekle</p>
            <ContactPersonForm customerId={c.id} />
          </div>
        )}
      </section>

      <section className="card mt-4">
        <h2 className="mb-2 font-semibold">KVKK</h2>
        <p className="text-sm">
          Açık rıza: {c.kvkkConsent ? <Badge tone="green">Var · {formatDate(c.kvkkConsentAt)}</Badge> : <Badge tone="amber">Yok</Badge>}
        </p>
        {c.kvkkConsentText && <p className="mt-2 text-xs text-muted-foreground">{c.kvkkConsentText}</p>}
        {c.deletionRequests.length > 0 && (
          <ul className="mt-3 text-sm">
            {c.deletionRequests.map((r) => (
              <li key={r.id}>
                Silme talebi {formatDate(r.createdAt)} ·{" "}
                {r.status === "PENDING" ? <Badge tone="amber">Bekliyor</Badge> : r.status === "COMPLETED" ? <Badge tone="green">Uygulandı</Badge> : <Badge>Reddedildi</Badge>}
                {r.reason && <span className="ml-2 text-muted-foreground">{r.reason}</span>}
              </li>
            ))}
          </ul>
        )}
        {canEdit && !c.deletionRequests.some((r) => r.status === "PENDING") && (
          <form action={deletionRequestAction.bind(null, c.id)} className="mt-3 flex flex-wrap gap-2">
            <input className="input max-w-md" name="reason" placeholder="Talep notu (isteğe bağlı)" />
            <ConfirmSubmit message="KVKK silme talebi oluşturulsun mu? Yönetici onaylayınca CRM'deki kişisel veriler anonimleştirilir. Paraşüt'teki muhasebe kayıtları değişmez.">
              Silme talebi oluştur
            </ConfirmSubmit>
          </form>
        )}
      </section>

      {history.length > 0 && (
        <section className="card mt-4">
          <h2 className="mb-2 font-semibold">Son değişiklikler</h2>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {history.map((h) => (
              <li key={h.id.toString()}>
                {formatDateTime(h.createdAt)} · <span className="font-mono">{h.action}</span>
                {h.changes && typeof h.changes === "object" && !Array.isArray(h.changes) && (
                  <span className="ml-1">({Object.keys(h.changes).join(", ")})</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { resolveSyncErrorAction, retrySyncErrorAction } from "../actions";

const JOB_LABELS: Record<string, string> = {
  "parasut.customer.push": "Müşteri → Paraşüt",
  "parasut.customer.pull": "Paraşüt → Müşteri (bakiye)",
  "parasut.contacts.import": "Cari içe aktarım",
  "parasut.token.keepalive": "Token yenileme",
  "parasut.products.sync": "Ürün senkronu",
  "parasut.offer.push": "Teklif → Paraşüt",
  "parasut.offer.status": "Teklif durumu → Paraşüt",
};

export default async function SyncErrorsPage(props: PageProps<"/ayarlar/senkron-hatalari">) {
  const user = await requireUser();
  if (!can(user, "sync_errors.manage")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const showResolved = sp.durum === "cozulen";
  const errors = await db.syncError.findMany({
    where: showResolved ? { resolvedAt: { not: null } } : { resolvedAt: null },
    orderBy: { lastAttemptAt: "desc" },
    take: 200,
  });
  const recentLogs = await db.apiLog.findMany({ orderBy: { createdAt: "desc" }, take: 20 });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Senkron hataları"
        description="Paraşüt ile alışverişte başarısız olan işler. Yeniden dene, işi tekrar kuyruğa alır."
        actions={
          <a className="btn-secondary" href={showResolved ? "/ayarlar/senkron-hatalari" : "/ayarlar/senkron-hatalari?durum=cozulen"}>
            {showResolved ? "Açık hatalar" : "Çözülenler"}
          </a>
        }
      />
      {errors.length === 0 && <Notice tone="ok">{showResolved ? "Çözülmüş hata yok." : "Açık senkron hatası yok."}</Notice>}
      {errors.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>İş</th>
                <th>Kayıt</th>
                <th>Hata</th>
                <th>Deneme</th>
                <th>Son deneme</th>
                {!showResolved && <th></th>}
              </tr>
            </thead>
            <tbody>
              {errors.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{JOB_LABELS[e.jobType] ?? e.jobType}</td>
                  <td>
                    {e.entityType === "customer" ? (
                      <a className="text-sky-700 underline" href={`/musteriler/${e.entityId}`}>Müşteri</a>
                    ) : e.entityType === "quote" ? (
                      <a className="text-sky-700 underline" href={`/teklifler/${e.entityId}`}>Teklif</a>
                    ) : (
                      e.entityType
                    )}
                  </td>
                  <td className="max-w-md text-sm">{e.message}</td>
                  <td>{e.attempts}</td>
                  <td className="whitespace-nowrap">{formatDateTime(e.lastAttemptAt)}</td>
                  {!showResolved && (
                    <td className="whitespace-nowrap">
                      <div className="flex gap-2">
                        <form action={retrySyncErrorAction.bind(null, e.id)}>
                          <SubmitButton className="btn" pendingText="…">Yeniden dene</SubmitButton>
                        </form>
                        <form action={resolveSyncErrorAction.bind(null, e.id)}>
                          <ConfirmSubmit message="Hata çözüldü olarak işaretlensin mi?">Çözüldü</ConfirmSubmit>
                        </form>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="card overflow-x-auto p-0">
        <h2 className="p-4 font-semibold">Son Paraşüt istekleri</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Zaman</th>
              <th>İstek</th>
              <th>Durum</th>
              <th>Süre</th>
            </tr>
          </thead>
          <tbody>
            {recentLogs.map((l) => (
              <tr key={String(l.id)}>
                <td className="whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                <td className="font-mono text-xs">{l.method} {l.path}</td>
                <td>{l.status ?? (l.error ? "hata" : "—")}</td>
                <td>{l.durationMs} ms</td>
              </tr>
            ))}
            {recentLogs.length === 0 && (
              <tr><td colSpan={4} className="text-zinc-500">Henüz istek yok.</td></tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

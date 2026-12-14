import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import type { ImportSummary } from "@/lib/parasut/contacts";
import { getConnection } from "@/lib/parasut/tokens";
import { disconnectAction, startImportAction } from "../actions";
import { CheckConnection } from "./check-button";
import { redirect } from "next/navigation";
import { getInvoiceSettings } from "@/lib/invoices/service";
import { saveInvoiceSettingsAction } from "../../faturalar/actions";

const ERRORS: Record<string, string> = {
  ayar: "PARASUT_CLIENT_ID ve PARASUT_CLIENT_SECRET .env dosyasında tanımlı değil.",
  state: "Güvenlik doğrulaması başarısız oldu (süre dolmuş olabilir). Tekrar deneyin.",
  token: "Paraşüt'ten token alınamadı. Client bilgilerini ve geri dönüş adresini kontrol edin.",
  eksik: "Paraşüt'ten eksik yanıt geldi.",
  yetki: "Bu işlem için yetkiniz yok.",
  baglanti: "Önce Paraşüt bağlantısını kurun.",
  access_denied: "Paraşüt'te izin verilmedi.",
};

function daysSince(d: Date) {
  return Math.floor((new Date().getTime() - d.getTime()) / 86_400_000);
}

export default async function ParasutSettings(props: PageProps<"/ayarlar/parasut">) {
  const user = await requireUser();
  if (!can(user, "parasut.connect") && !can(user, "parasut.sync")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const e = env();
  const conn = await getConnection();
  const lastImport = (await db.setting.findUnique({ where: { key: "parasut.lastImport" } }))?.value as ImportSummary | undefined;
  const invSettings = await getInvoiceSettings();
  const refreshAgeDays = conn ? daysSince(conn.refreshedAt) : 0;

  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Paraşüt bağlantısı" description={`Firma no: ${e.PARASUT_COMPANY_ID || "tanımlı değil"} · ${e.PARASUT_API_BASE}`} />
      {sp.baglandi && <Notice tone="ok">Paraşüt hesabı bağlandı.</Notice>}
      {sp.aktarim && <Notice tone="ok">İçe aktarım kuyruğa alındı. Worker çalışıyorsa birkaç dakika içinde tamamlanır.</Notice>}
      {sp.fatura && <Notice tone="ok">Fatura ayarları kaydedildi.</Notice>}
      {typeof sp.hata === "string" && <Notice tone="error">{ERRORS[sp.hata] ?? `Hata: ${sp.hata}`}</Notice>}
      {!e.PARASUT_WRITES_ENABLED && (
        <Notice tone="warn">
          Güvenlik kilidi açık: <code>PARASUT_WRITES_ENABLED=false</code>. CRM Paraşüt&apos;ten yalnızca okur, hiçbir kayıt yazmaz.
          Test firmasında denedikten ve onay verdikten sonra <code>true</code> yapılır.
        </Notice>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Durum</h2>
        {conn ? (
          <>
            <p className="text-sm">
              Bağlı · {conn.connectedEmail ?? "—"} · bağlantı {formatDateTime(conn.connectedAt)} · son token yenileme {formatDateTime(conn.refreshedAt)}
            </p>
            {refreshAgeDays > 20 && (
              <Notice tone="warn">Token {refreshAgeDays} gündür yenilenmedi. 30 günü geçerse yeniden bağlanmak gerekir; worker&apos;ın çalıştığından emin olun.</Notice>
            )}
            <div className="flex flex-wrap gap-2">
              {can(user, "parasut.connect") && <CheckConnection />}
              {can(user, "parasut.connect") && <a href="/api/parasut/connect" className="btn-secondary">Yeniden bağla</a>}
              {can(user, "parasut.connect") && (
                <form action={disconnectAction}>
                  <ConfirmSubmit message="Bağlantı kesilsin mi? CRM'deki token'lar silinir; Paraşüt'teki veriler etkilenmez.">Bağlantıyı kes</ConfirmSubmit>
                </form>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Bağlanan Paraşüt kullanıcısında Ayarlar &gt; Kullanıcılar altında &quot;Uygulama Entegrasyonları&quot; yetkisi açık olmalıdır.
              Bu iş için ayrı bir entegrasyon kullanıcısı önerilir.
            </p>
            {can(user, "parasut.connect") && <a href="/api/parasut/connect" className="btn">Paraşüt Hesabımı Bağla</a>}
          </>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Müşterileri içe aktar</h2>
        <p className="text-sm text-muted-foreground">
          Paraşüt&apos;teki müşteri carilerini CRM&apos;e aktarır. Aynı VKN&apos;li müşteri CRM&apos;de varsa yenisi açılmaz, mevcut kayıt bağlanır.
          Paraşüt&apos;te aynı VKN&apos;li birden fazla cari varsa Senkron Hataları&apos;na düşer. Bu işlem Paraşüt&apos;e hiçbir şey yazmaz.
        </p>
        {lastImport && (
          <p className="text-sm">
            Son aktarım {formatDateTime(lastImport.finishedAt)}: {lastImport.scanned} cari tarandı, {lastImport.created} yeni, {lastImport.linked} eşleştirildi,{" "}
            {lastImport.updated} güncellendi, {lastImport.duplicates} mükerrer.
          </p>
        )}
        {can(user, "parasut.sync") && conn && (
          <form action={startImportAction}>
            <SubmitButton pendingText="Kuyruğa alınıyor…">İçe aktarımı başlat</SubmitButton>
          </form>
        )}
      </section>
      {can(user, "settings.manage") && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Fatura ayarları</h2>
          <form action={saveInvoiceSettingsAction} className="space-y-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="sendEnabled" defaultChecked={invSettings.sendEnabled} />
              CRM&apos;de &quot;Gönder&quot; butonu açık (kapalıysa e-Fatura / e-Arşiv gönderimi Paraşüt&apos;te yapılır)
            </label>
            <div>
              <label className="label" htmlFor="scenario">e-Fatura senaryosu</label>
              <select id="scenario" name="scenario" defaultValue={invSettings.eInvoiceScenario} className="input w-56">
                <option value="basic">Temel fatura</option>
                <option value="commercial">Ticari fatura</option>
              </select>
            </div>
            <SubmitButton className="btn-secondary">Kaydet</SubmitButton>
          </form>
        </section>
      )}
    </div>
  );
}

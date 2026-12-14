import { Badge } from "@/components/badges";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { can, type CurrentUser } from "@/lib/auth/current-user";
import { formatDate, formatDateTime } from "@/lib/format";
import { INVOICE_STATUS_LABELS } from "@/lib/invoices/service";
import { retryInvoiceAction, sendInvoiceAction } from "./actions";

type Req = {
  id: string;
  status: keyof typeof INVOICE_STATUS_LABELS;
  issueDate: Date;
  parasutInvoiceId: string | null;
  invoiceNo: string | null;
  eDocKind: "E_INVOICE" | "E_ARCHIVE" | null;
  error: string | null;
  updatedAt: Date;
};

const TONE = { PENDING: "amber", CREATED: "green", SENDING: "amber", SENT: "green", ERROR: "red" } as const;

export function InvoiceStatus({ r }: { r: Req }) {
  return <Badge tone={TONE[r.status]}>{INVOICE_STATUS_LABELS[r.status]}</Badge>;
}

/** Fatura talebinin durumu ve Gönder / Yeniden dene butonları */
export function InvoicePanel({ r, user, back, sendEnabled }: { r: Req; user: CurrentUser; back: string; sendEnabled: boolean }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center gap-2"><InvoiceStatus r={r} /><span className="text-xs text-muted-foreground">{formatDateTime(r.updatedAt)}</span></div>
      <p>Fatura tarihi: {formatDate(r.issueDate)}</p>
      {r.parasutInvoiceId && <p>Paraşüt fatura: #{r.parasutInvoiceId}{r.invoiceNo ? ` · No ${r.invoiceNo}` : ""}</p>}
      {r.eDocKind && <p>{r.eDocKind === "E_INVOICE" ? "e-Fatura" : "e-Arşiv"}</p>}
      {r.error && <p className="text-xs text-red-700">{r.error}</p>}
      {r.status === "CREATED" && can(user, "invoices.send") && sendEnabled && (
        <form action={sendInvoiceAction.bind(null, r.id, back)}>
          <ConfirmSubmit className="btn w-full" message="Fatura alıcının durumuna göre e-Fatura veya e-Arşiv olarak resmileştirilecek. Bu işlem geri alınamaz. Gönderilsin mi?">
            Gönder
          </ConfirmSubmit>
        </form>
      )}
      {r.status === "CREATED" && can(user, "invoices.send") && !sendEnabled && <p className="text-xs text-muted-foreground">Gönderim Paraşüt&apos;ten yapılıyor (ayarlardan kapalı).</p>}
      {r.status === "ERROR" && can(user, "invoices.create") && (
        <form action={retryInvoiceAction.bind(null, r.id, back)}>
          <SubmitButton className="btn-secondary w-full">Yeniden dene</SubmitButton>
        </form>
      )}
    </div>
  );
}

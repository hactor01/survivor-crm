"use client";
import { useFormStatus } from "react-dom";

/** Silme onayı: Paraşüt kopyası varsa bunu açıkça söyler. */
export function DeleteQuoteButton({ number, hasParasutCopy }: { number: string; hasParasutCopy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      <input type="hidden" name="confirmed" value="" />
      <button
        type="submit"
        className="btn-danger"
        disabled={pending}
        onClick={(e) => {
          const msg = hasParasutCopy
            ? `${number} numaralı teklif CRM'den silinecek.\n\nBu teklifin Paraşüt'teki kopyası da SİLİNECEK.\nFaturalara ve carilere dokunulmaz.\n\nBu işlem geri alınamaz. Onaylıyor musunuz?`
            : `${number} numaralı teklif CRM'den silinecek. Bu işlem geri alınamaz. Onaylıyor musunuz?`;
          if (!window.confirm(msg)) {
            e.preventDefault();
            return;
          }
          const form = e.currentTarget.form;
          const input = form?.elements.namedItem("confirmed") as HTMLInputElement | null;
          if (input) input.value = "yes";
        }}
      >
        {pending ? "Siliniyor…" : "Sil"}
      </button>
    </>
  );
}

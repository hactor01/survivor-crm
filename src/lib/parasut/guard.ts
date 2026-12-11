import { ParasutGuardError } from "./errors";

/**
 * KESİN KURAL: CRM, Paraşüt'ten hiçbir veriyi silmez.
 *
 * Tek istisna, kullanıcının onay penceresinde açıkça onayladığı, henüz
 * faturalanmamış bir teklif kaydının (sales_offers/{id}) silinmesidir.
 * Bu istisna ayrıca `allowSalesOfferDelete` bayrağı ister; bayrak yalnızca
 * teklif silme servisinde, onay kontrolünden sonra verilir.
 */
const SALES_OFFER_DELETE = /^sales_offers\/\d+$/;

export type GuardOptions = {
  writesEnabled: boolean;
  allowSalesOfferDelete?: boolean;
};

export function assertRequestAllowed(method: string, path: string, opts: GuardOptions) {
  const m = method.toUpperCase();
  const p = path.replace(/^\/+/, "").split("?")[0];

  if (m === "DELETE") {
    if (!(opts.allowSalesOfferDelete && SALES_OFFER_DELETE.test(p))) {
      throw new ParasutGuardError(
        `Paraşüt'te silme yasaktır (${m} ${p}). Yalnızca onaylanmış teklif silme işlemine izin verilir.`,
      );
    }
  }

  if (m !== "GET" && !opts.writesEnabled) {
    throw new ParasutGuardError(
      `Paraşüt'e yazma kapalı (PARASUT_WRITES_ENABLED=false). Engellenen istek: ${m} ${p}`,
    );
  }

  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(m)) {
    throw new ParasutGuardError(`Desteklenmeyen HTTP yöntemi: ${m}`);
  }
}

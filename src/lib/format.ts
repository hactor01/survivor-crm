const dateFmt = new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Istanbul" });
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

/** GG.AA.YYYY */
export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return dateFmt.format(new Date(d));
}

/** GG.AA.YYYY SS:DD (İstanbul saati) */
export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return dateTimeFmt.format(new Date(d));
}

const CURRENCY: Record<string, string> = { TRL: "TRY", TL: "TRY", TRY: "TRY", USD: "USD", EUR: "EUR", GBP: "GBP" };

export function formatMoney(v: { toString(): string } | number | string | null | undefined, currency = "TRY"): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v.toString());
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: CURRENCY[currency] ?? currency }).format(n);
}

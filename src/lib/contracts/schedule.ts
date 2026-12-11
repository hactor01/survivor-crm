/** Sözleşme ödeme planı: başlangıç–bitiş arasında döneme göre taksit tarihleri. */
export type Period = "NONE" | "ONE_TIME" | "MONTHLY" | "QUARTERLY" | "YEARLY";

export const PERIOD_LABELS: Record<Period, string> = {
  NONE: "Ödeme yok",
  ONE_TIME: "Tek seferlik",
  MONTHLY: "Aylık",
  QUARTERLY: "3 aylık",
  YEARLY: "Yıllık",
};

const STEP: Record<Period, number> = { NONE: 0, ONE_TIME: 0, MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
const MAX_INSTALLMENTS = 120;

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay)); // 31 Ocak + 1 ay = 28/29 Şubat
  return target.toISOString().slice(0, 10);
}

/** YYYY-MM-DD tarih listesi. Bitiş tarihi yoksa 12 dönem üretilir. */
export function scheduleDates(period: Period, start: string, end: string | null): string[] {
  if (period === "NONE") return [];
  if (period === "ONE_TIME") return [start];
  const out: string[] = [];
  const limit = end ? MAX_INSTALLMENTS : 12;
  for (let i = 0; i < limit; i++) {
    const d = addMonths(start, i * STEP[period]);
    if (end && d > end) break;
    out.push(d);
  }
  return out;
}

export function periodDescription(period: Period, date: string): string {
  const [y, m] = date.split("-");
  if (period === "MONTHLY") return `${m}.${y} dönemi`;
  if (period === "QUARTERLY") return `${m}.${y} başlangıçlı 3 aylık dönem`;
  if (period === "YEARLY") return `${y} yılı`;
  return "Tek seferlik";
}

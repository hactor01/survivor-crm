import { audit } from "@/lib/audit";
import { db } from "@/lib/db";

/** Worker'dan da çağrılır; bu yüzden "server-only" içermez. */
export function todayIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

/** Süresi dolan, otomatik yenilenmeyen sözleşmeleri "Süresi doldu" yapar (günlük iş). */
export async function expireContracts() {
  const today = new Date(`${todayIso()}T00:00:00Z`);
  const list = await db.contract.findMany({ where: { status: "SIGNED", autoRenew: false, endDate: { lt: today } }, select: { id: true } });
  for (const c of list) {
    await db.$transaction(async (tx) => {
      await tx.contract.update({ where: { id: c.id }, data: { status: "EXPIRED" } });
      await audit(tx, { userId: null, entity: "contract", entityId: c.id, action: "expire.auto" });
    });
  }
  return list.length;
}

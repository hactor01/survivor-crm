import "server-only";
import { can, type CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";

/** Sorumlu seçimi yalnızca tüm müşterileri görebilenlere açılır; listede satış yetkili aktif kullanıcılar. */
export async function ownerOptions(user: CurrentUser) {
  if (!can(user, "customers.read.all")) return null;
  return db.user.findMany({
    where: { active: true, role: { permissions: { some: { permission: { in: ["customers.read.own", "customers.write"] } } } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

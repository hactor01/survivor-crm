import "server-only";
import { can, type CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import type { EditorProduct } from "./quote-editor";

export async function editorData(user: CurrentUser, includeProductIds: string[] = [], includeCustomerId?: string) {
  const [customers, products, owners] = await Promise.all([
    db.customer.findMany({
      where: {
        OR: [
          { archivedAt: null, anonymizedAt: null, ...(can(user, "customers.read.all") ? {} : { ownerId: user.id }) },
          ...(includeCustomerId ? [{ id: includeCustomerId }] : []),
        ],
      },
      select: { id: true, title: true },
      orderBy: { title: "asc" },
    }),
    db.product.findMany({
      where: { OR: [{ archived: false, missingInParasut: false }, { id: { in: includeProductIds } }] },
      orderBy: { name: "asc" },
    }),
    can(user, "quotes.read.all")
      ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve(null),
  ]);
  const ps: EditorProduct[] = products.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    unit: p.unit,
    vatRate: Number(p.vatRate),
    listPrice: p.listPrice != null ? Number(p.listPrice) : null,
    currency: p.currency,
  }));
  return { customers, products: ps, owners };
}

export function todayIstanbul() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

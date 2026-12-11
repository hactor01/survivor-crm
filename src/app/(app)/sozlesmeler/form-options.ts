import "server-only";
import { can, type CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import type { ContractFormOptions } from "./contract-form";

export async function contractFormOptions(user: CurrentUser, includeCustomerId?: string | null): Promise<ContractFormOptions> {
  const customerWhere = can(user, "customers.read.all") ? {} : { ownerId: user.id };
  const [types, templates, customers, employees, quotes, owners] = await Promise.all([
    db.contractType.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.contractTemplate.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, typeId: true, name: true, version: true } }),
    db.customer.findMany({
      where: { OR: [{ ...customerWhere, archivedAt: null, anonymizedAt: null }, ...(includeCustomerId ? [{ id: includeCustomerId }] : [])] },
      select: { id: true, title: true },
      orderBy: { title: "asc" },
    }),
    can(user, "contracts.hr") ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve(null),
    db.quote.findMany({
      where: { archivedAt: null, status: { in: ["SENT", "ACCEPTED"] }, ...(can(user, "quotes.read.all") ? {} : { ownerId: user.id }) },
      select: { id: true, customerId: true, number: true, title: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    can(user, "contracts.read.all") ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve(null),
  ]);
  return {
    types: types.map((t) => ({ id: t.id, name: t.name, counterparty: t.counterparty, isHr: t.isHr })),
    templates,
    customers,
    employees,
    quotes,
    owners,
  };
}

import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { assertCan, can, ForbiddenError, type CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { getConnection } from "@/lib/parasut/tokens";
import type { ContactPersonInput, CustomerInput } from "./schema";

export class DuplicateTaxNumberError extends Error {
  constructor(public readonly existingId: string) {
    super("Bu vergi numarasıyla kayıtlı bir müşteri zaten var.");
    this.name = "DuplicateTaxNumberError";
  }
}

/** Kullanıcının görebileceği müşteriler için filtre. Satış yalnızca kendi müşterilerini görür. */
export function visibilityFilter(user: CurrentUser): Prisma.CustomerWhereInput {
  if (can(user, "customers.read.all")) return {};
  if (can(user, "customers.read.own")) return { ownerId: user.id };
  throw new ForbiddenError();
}

export async function listCustomers(
  user: CurrentUser,
  opts: { q?: string; page?: number; archived?: boolean; pageSize?: number } = {},
) {
  const pageSize = opts.pageSize ?? 25;
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const where: Prisma.CustomerWhereInput = {
    AND: [
      visibilityFilter(user),
      { archivedAt: opts.archived ? { not: null } : null },
      q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { shortName: { contains: q, mode: "insensitive" } },
              { taxNumber: { contains: q } },
              { email: { contains: q, mode: "insensitive" } },
              { contactPersons: { some: { name: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : {},
    ],
  };
  const [items, total] = await Promise.all([
    db.customer.findMany({
      where,
      orderBy: { title: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { owner: { select: { name: true } } },
    }),
    db.customer.count({ where }),
  ]);
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getCustomer(user: CurrentUser, id: string) {
  return db.customer.findFirst({
    where: { AND: [{ id }, visibilityFilter(user)] },
    include: {
      owner: { select: { id: true, name: true } },
      contactPersons: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
      deletionRequests: { orderBy: { createdAt: "desc" } },
    },
  });
}

/** Paraşüt'e yazma açık ve bağlantı kuruluysa müşteriyi senkron kuyruğuna ekler. */
async function schedulePush(customerId: string) {
  if (!env().PARASUT_WRITES_ENABLED || !(await getConnection())) return false;
  await db.customer.update({ where: { id: customerId }, data: { syncStatus: "PENDING" } });
  await enqueue(QUEUES.pushCustomer, { customerId }, customerId);
  return true;
}

function ownerFor(user: CurrentUser, requested: string | null | undefined) {
  // Yalnızca tüm müşterileri görebilenler sorumluyu değiştirebilir; satışçı kendini atar.
  if (can(user, "customers.read.all")) return requested ?? null;
  return user.id;
}

async function assertTaxNumberFree(taxNumber: string | null, exceptId?: string) {
  if (!taxNumber) return;
  const existing = await db.customer.findUnique({ where: { taxNumber } });
  if (existing && existing.id !== exceptId) throw new DuplicateTaxNumberError(existing.id);
}

export async function createCustomer(user: CurrentUser, input: CustomerInput) {
  assertCan(user, "customers.write");
  await assertTaxNumberFree(input.taxNumber);
  const { kvkkConsent, kvkkConsentText, ownerId, ...rest } = input;
  const customer = await db.$transaction(async (tx) => {
    const c = await tx.customer.create({
      data: {
        ...rest,
        ownerId: ownerFor(user, ownerId),
        kvkkConsent,
        kvkkConsentText: kvkkConsent ? kvkkConsentText ?? null : null,
        kvkkConsentAt: kvkkConsent ? new Date() : null,
        createdById: user.id,
      },
    });
    await audit(tx, { userId: user.id, entity: "customer", entityId: c.id, action: "create", before: null, after: c });
    return c;
  });
  await schedulePush(customer.id);
  return customer;
}

export async function updateCustomer(user: CurrentUser, id: string, input: CustomerInput) {
  assertCan(user, "customers.write");
  const before = await getCustomer(user, id);
  if (!before) throw new ForbiddenError("Müşteri bulunamadı veya erişim yetkiniz yok.");
  if (before.anonymizedAt) throw new ForbiddenError("Anonimleştirilmiş müşteri düzenlenemez.");
  await assertTaxNumberFree(input.taxNumber, id);
  const { kvkkConsent, kvkkConsentText, ownerId, ...rest } = input;
  const consentChanged = kvkkConsent !== before.kvkkConsent;
  const after = await db.$transaction(async (tx) => {
    const c = await tx.customer.update({
      where: { id },
      data: {
        ...rest,
        ownerId: can(user, "customers.read.all") ? ownerId ?? null : before.ownerId,
        kvkkConsent,
        ...(consentChanged
          ? { kvkkConsentAt: kvkkConsent ? new Date() : null, kvkkConsentText: kvkkConsent ? kvkkConsentText ?? null : null }
          : {}),
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { owner: _o, contactPersons: _c, deletionRequests: _d, ...plainBefore } = before;
    await audit(tx, { userId: user.id, entity: "customer", entityId: id, action: "update", before: plainBefore, after: c });
    return c;
  });
  await schedulePush(id);
  return after;
}

export async function setArchived(user: CurrentUser, id: string, archived: boolean) {
  assertCan(user, "customers.archive");
  const before = await getCustomer(user, id);
  if (!before) throw new ForbiddenError("Müşteri bulunamadı.");
  // Arşivleme yalnızca CRM'dedir; Paraşüt'teki cariye dokunulmaz.
  await db.$transaction(async (tx) => {
    await tx.customer.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, {
      userId: user.id,
      entity: "customer",
      entityId: id,
      action: archived ? "archive" : "unarchive",
    });
  });
}

export async function addContactPerson(user: CurrentUser, customerId: string, input: ContactPersonInput) {
  assertCan(user, "customers.write");
  const customer = await getCustomer(user, customerId);
  if (!customer || customer.anonymizedAt) throw new ForbiddenError("Müşteri bulunamadı.");
  await db.$transaction(async (tx) => {
    if (input.isPrimary) await tx.contactPerson.updateMany({ where: { customerId }, data: { isPrimary: false } });
    const p = await tx.contactPerson.create({ data: { ...input, customerId } });
    await audit(tx, { userId: user.id, entity: "contact_person", entityId: p.id, action: "create", before: null, after: p });
  });
  await schedulePush(customerId);
}

export async function updateContactPerson(user: CurrentUser, personId: string, input: ContactPersonInput) {
  assertCan(user, "customers.write");
  const person = await db.contactPerson.findUnique({ where: { id: personId } });
  if (!person || !(await getCustomer(user, person.customerId))) throw new ForbiddenError("Kişi bulunamadı.");
  await db.$transaction(async (tx) => {
    if (input.isPrimary) {
      await tx.contactPerson.updateMany({ where: { customerId: person.customerId }, data: { isPrimary: false } });
    }
    const p = await tx.contactPerson.update({ where: { id: personId }, data: input });
    await audit(tx, { userId: user.id, entity: "contact_person", entityId: p.id, action: "update", before: person, after: p });
  });
  await schedulePush(person.customerId);
}

/**
 * Yetkili kişiyi CRM'den kaldırır. Paraşüt'teki yetkili kişi kaydı SİLİNMEZ
 * (Paraşüt'ten veri silme yasağı); bu yüzden Paraşüt'e bağlı kişiler için bu işlem yalnızca
 * CRM kaydını kaldırır ve değişiklik kaydına not düşer.
 */
export async function removeContactPerson(user: CurrentUser, personId: string) {
  assertCan(user, "customers.write");
  const person = await db.contactPerson.findUnique({ where: { id: personId } });
  if (!person || !(await getCustomer(user, person.customerId))) throw new ForbiddenError("Kişi bulunamadı.");
  await db.$transaction(async (tx) => {
    await tx.contactPerson.delete({ where: { id: personId } });
    await audit(tx, {
      userId: user.id,
      entity: "contact_person",
      entityId: personId,
      action: "delete_crm_only",
      before: person,
      after: null,
    });
  });
}

export async function requestSync(user: CurrentUser, customerId: string) {
  const customer = await getCustomer(user, customerId);
  if (!customer) throw new ForbiddenError("Müşteri bulunamadı.");
  if (!can(user, "parasut.sync") && !can(user, "customers.write")) throw new ForbiddenError();
  if (!(await getConnection())) throw new Error("Paraşüt bağlantısı kurulmamış.");
  if (env().PARASUT_WRITES_ENABLED && !customer.anonymizedAt) {
    await schedulePush(customerId);
    return "push" as const;
  }
  if (customer.parasutContactId) {
    await enqueue(QUEUES.pullCustomer, { customerId }, customerId);
    return "pull" as const;
  }
  return "none" as const;
}

// ---------- KVKK ----------

export async function createDeletionRequest(user: CurrentUser, customerId: string, reason: string | null) {
  assertCan(user, "customers.write");
  const customer = await getCustomer(user, customerId);
  if (!customer) throw new ForbiddenError("Müşteri bulunamadı.");
  const req = await db.dataDeletionRequest.create({
    data: { customerId, requestedById: user.id, reason },
  });
  await audit(db, { userId: user.id, entity: "customer", entityId: customerId, action: "kvkk.request", changes: { requestId: req.id } });
  return req;
}

/**
 * KVKK silme talebini uygular: CRM'deki kişisel veriler anonimleştirilir.
 * Paraşüt'teki cari ve faturalar yasal saklama yükümlülüğü ve silme yasağı nedeniyle değişmez.
 */
export async function completeDeletionRequest(user: CurrentUser, requestId: string) {
  assertCan(user, "kvkk.manage");
  const req = await db.dataDeletionRequest.findUnique({ where: { id: requestId }, include: { customer: true } });
  if (!req || req.status !== "PENDING") throw new Error("Talep bulunamadı veya zaten işlenmiş.");
  await db.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: req.customerId },
      data: {
        title: `Anonim müşteri ${req.customerId.slice(-6)}`,
        // Şahıs müşteride TCKN kişisel veridir; firmanın VKN'si kalır.
        ...(req.customer.type === "PERSON" ? { taxNumber: null } : {}),
        shortName: null,
        email: null,
        phone: null,
        address: null,
        postalCode: null,
        notes: null,
        kvkkConsent: false,
        kvkkConsentText: null,
        anonymizedAt: new Date(),
      },
    });
    await tx.contactPerson.updateMany({
      where: { customerId: req.customerId },
      data: { name: "Anonim", email: null, phone: null, notes: null, title: null },
    });
    await tx.dataDeletionRequest.update({ where: { id: requestId }, data: { status: "COMPLETED", completedAt: new Date() } });
    await audit(tx, { userId: user.id, entity: "customer", entityId: req.customerId, action: "kvkk.anonymize", changes: { requestId } });
  });
}

export async function rejectDeletionRequest(user: CurrentUser, requestId: string) {
  assertCan(user, "kvkk.manage");
  const req = await db.dataDeletionRequest.update({ where: { id: requestId }, data: { status: "REJECTED", completedAt: new Date() } });
  await audit(db, { userId: user.id, entity: "customer", entityId: req.customerId, action: "kvkk.reject", changes: { requestId } });
}

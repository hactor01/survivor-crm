import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { assertCan, can, ForbiddenError, type CurrentUser } from "@/lib/auth/current-user";
import { getCompany } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { nextNumber } from "@/lib/numbering";
import { PERIOD_LABELS, periodDescription, scheduleDates, type Period } from "./schedule";
import type { ContractInput } from "./schema";
import { renderTemplate } from "./template";
import { todayIso } from "./expire";

export class ContractRuleError extends Error {}

export const CONTRACT_STATUS_LABELS = {
  DRAFT: "Taslak",
  SENT: "İmzaya gönderildi",
  SIGNED: "Yürürlükte",
  EXPIRED: "Süresi doldu",
  TERMINATED: "Feshedildi",
} as const;

/** Müşteri sözleşmeleri: tümü veya sorumlu olduğu. Çalışan sözleşmeleri yalnızca İK yetkisiyle. */
export function contractVisibility(user: CurrentUser): Prisma.ContractWhereInput {
  const or: Prisma.ContractWhereInput[] = [];
  if (can(user, "contracts.read.all")) or.push({ counterparty: "CUSTOMER" });
  else if (can(user, "contracts.read.own")) or.push({ counterparty: "CUSTOMER", OR: [{ ownerId: user.id }, { createdById: user.id }] });
  if (can(user, "contracts.hr")) or.push({ counterparty: "EMPLOYEE" });
  if (!or.length) throw new ForbiddenError();
  return { OR: or };
}

export function canSeeContracts(user: CurrentUser) {
  return can(user, "contracts.read.all") || can(user, "contracts.read.own") || can(user, "contracts.hr");
}

const dayIso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);
export { todayIso };

export async function listContracts(
  user: CurrentUser,
  opts: { q?: string; status?: string; typeId?: string; expiring?: boolean; archived?: boolean; customerId?: string; page?: number; pageSize?: number } = {},
) {
  const pageSize = opts.pageSize ?? 25;
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const today = todayIso();
  const horizon = new Date(`${today}T00:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 90);
  const where: Prisma.ContractWhereInput = {
    AND: [
      contractVisibility(user),
      { archivedAt: opts.archived ? { not: null } : null },
      opts.status && opts.status in CONTRACT_STATUS_LABELS ? { status: opts.status as keyof typeof CONTRACT_STATUS_LABELS } : {},
      opts.typeId ? { typeId: opts.typeId } : {},
      opts.customerId ? { customerId: opts.customerId } : {},
      opts.expiring ? { status: "SIGNED", endDate: { not: null, lte: horizon } } : {},
      q
        ? {
            OR: [
              { number: { contains: q, mode: "insensitive" } },
              { title: { contains: q, mode: "insensitive" } },
              { customer: { title: { contains: q, mode: "insensitive" } } },
              { employee: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {},
    ],
  };
  const [items, total] = await Promise.all([
    db.contract.findMany({
      where,
      include: { type: true, customer: { select: { id: true, title: true } }, employee: { select: { id: true, name: true } } },
      orderBy: opts.expiring ? { endDate: "asc" } : { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.contract.count({ where }),
  ]);
  return { items, total, page, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Bitişine `noticeDays` günden az kalan yürürlükteki sözleşmeler (özet ekranı için). */
export async function expiringContracts(user: CurrentUser) {
  const today = todayIso();
  const list = await db.contract.findMany({
    where: { AND: [contractVisibility(user), { status: "SIGNED", archivedAt: null, endDate: { not: null } }] },
    include: { customer: { select: { title: true } }, employee: { select: { name: true } } },
    orderBy: { endDate: "asc" },
    take: 200,
  });
  return list.filter((c) => {
    const left = (c.endDate!.getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000;
    return left <= c.noticeDays;
  });
}

export async function getContract(user: CurrentUser, id: string) {
  return db.contract.findFirst({
    where: { AND: [{ id }, contractVisibility(user)] },
    include: {
      type: true,
      template: { select: { id: true, name: true, version: true } },
      customer: { include: { contactPersons: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], take: 1 } } },
      employee: { select: { id: true, name: true, email: true } },
      quote: { select: { id: true, number: true, title: true } },
      owner: { select: { id: true, name: true } },
      installments: { orderBy: { dueDate: "asc" } },
    },
  });
}

export async function contractFiles(contractId: string) {
  return db.storedFile.findMany({ where: { entityType: "contract", entityId: contractId }, orderBy: { createdAt: "desc" } });
}

async function assertCounterparty(user: CurrentUser, input: ContractInput) {
  if (input.counterparty === "EMPLOYEE") {
    if (!can(user, "contracts.hr")) throw new ForbiddenError("Çalışan sözleşmesi için yetkiniz yok.");
    const e = await db.user.findUnique({ where: { id: input.employeeId! } });
    if (!e) throw new ContractRuleError("Çalışan bulunamadı.");
    return;
  }
  const where: Prisma.CustomerWhereInput = can(user, "customers.read.all") ? { id: input.customerId! } : { id: input.customerId!, ownerId: user.id };
  const c = await db.customer.findFirst({ where });
  if (!c) throw new ContractRuleError("Müşteri bulunamadı veya bu müşteriye erişiminiz yok.");
  if (c.anonymizedAt) throw new ContractRuleError("Anonimleştirilmiş müşteriyle sözleşme hazırlanamaz.");
  if (input.quoteId) {
    const q = await db.quote.findUnique({ where: { id: input.quoteId } });
    if (!q || q.customerId !== c.id) throw new ContractRuleError("Seçilen teklif bu müşteriye ait değil.");
  }
}

type RenderSource = {
  number: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  amount: number | null;
  currency: string;
  billingPeriod: Period;
  customerId: string | null;
  employeeId: string | null;
};

/** Şablon değişkenlerinin değerleri */
export async function templateValues(src: RenderSource) {
  const company = await getCompany();
  const customer = src.customerId
    ? await db.customer.findUnique({
        where: { id: src.customerId },
        include: { contactPersons: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], take: 1 } },
      })
    : null;
  const employee = src.employeeId ? await db.user.findUnique({ where: { id: src.employeeId } }) : null;
  const addr = (a?: string | null, d?: string | null, c?: string | null) => [a, [d, c].filter(Boolean).join(" / ")].filter(Boolean).join(", ");
  return {
    sozlesme_no: src.number,
    sozlesme_baslik: src.title,
    baslangic_tarihi: src.startDate ? formatDate(src.startDate) : null,
    bitis_tarihi: src.endDate ? formatDate(src.endDate) : null,
    tutar: src.amount != null ? formatMoney(src.amount, src.currency) : null,
    odeme_donemi: src.billingPeriod !== "NONE" ? PERIOD_LABELS[src.billingPeriod].toLocaleLowerCase("tr") : null,
    bugun: formatDate(new Date()),
    sirket_unvan: company.name,
    sirket_adres: company.address,
    sirket_vergi_dairesi: company.taxOffice,
    sirket_vkn: company.taxNumber,
    musteri_unvan: customer?.title,
    musteri_adres: customer ? addr(customer.address, customer.district, customer.city) : null,
    musteri_vergi_dairesi: customer?.taxOffice,
    musteri_vkn: customer?.taxNumber,
    musteri_yetkili: customer?.contactPersons[0]?.name,
    musteri_eposta: customer?.email,
    calisan_ad: employee?.name,
    calisan_eposta: employee?.email,
  };
}

function installmentRows(input: { billingPeriod: Period; startDate: string | null; endDate: string | null; amount: number | null; currency: string; vatRate: number }) {
  if (input.billingPeriod === "NONE" || !input.startDate || input.amount == null) return [];
  return scheduleDates(input.billingPeriod, input.startDate, input.endDate).map((d) => ({
    dueDate: toDate(d)!,
    description: periodDescription(input.billingPeriod, d),
    amount: input.amount!,
    currency: input.currency,
    vatRate: input.vatRate,
  }));
}

export async function createContract(user: CurrentUser, input: ContractInput) {
  assertCan(user, "contracts.write");
  await assertCounterparty(user, input);
  const type = await db.contractType.findUnique({ where: { id: input.typeId } });
  if (!type || !type.active) throw new ContractRuleError("Sözleşme türü bulunamadı.");
  if (type.isHr && input.counterparty !== "EMPLOYEE") throw new ContractRuleError("Personel sözleşmesinin karşı tarafı bir çalışan olmalı.");
  const template = input.templateId ? await db.contractTemplate.findUnique({ where: { id: input.templateId } }) : null;
  if (input.templateId && (!template || template.typeId !== type.id)) throw new ContractRuleError("Şablon bu türe ait değil.");

  return db.$transaction(async (tx) => {
    const number = await nextNumber(tx, "SZL");
    const values = await templateValues({ ...input, number, amount: input.amount ?? null, startDate: input.startDate ?? null, endDate: input.endDate ?? null });
    const body = template ? renderTemplate(template.body, values).text : "";
    const c = await tx.contract.create({
      data: {
        number,
        typeId: type.id,
        templateId: template?.id ?? null,
        templateVersion: template?.version ?? null,
        counterparty: input.counterparty,
        customerId: input.customerId,
        employeeId: input.employeeId,
        quoteId: input.quoteId ?? null,
        title: input.title,
        body,
        startDate: toDate(input.startDate),
        endDate: toDate(input.endDate),
        autoRenew: input.autoRenew,
        noticeDays: input.noticeDays,
        amount: input.amount ?? null,
        currency: input.currency,
        vatRate: input.vatRate,
        billingPeriod: input.billingPeriod,
        ownerId: can(user, "contracts.read.all") ? input.ownerId ?? user.id : user.id,
        createdById: user.id,
        installments: { create: installmentRows({ ...input, amount: input.amount ?? null, startDate: input.startDate ?? null, endDate: input.endDate ?? null }) },
      },
    });
    await audit(tx, { userId: user.id, entity: "contract", entityId: c.id, action: "create", changes: { number, type: type.name, counterparty: input.counterparty } });
    return c;
  });
}

async function loadDraft(user: CurrentUser, id: string) {
  assertCan(user, "contracts.write");
  const c = await getContract(user, id);
  if (!c) throw new ContractRuleError("Sözleşme bulunamadı.");
  if (c.status !== "DRAFT") throw new ContractRuleError("Yalnızca taslak sözleşme değiştirilebilir.");
  if (c.counterparty === "EMPLOYEE" && !can(user, "contracts.hr")) throw new ForbiddenError();
  return c;
}

export async function updateContract(user: CurrentUser, id: string, input: ContractInput, body: string) {
  const before = await loadDraft(user, id);
  await assertCounterparty(user, input);
  if (before.installments.some((i) => i.status === "INVOICED")) throw new ContractRuleError("Faturalanmış taksiti olan sözleşmenin ödeme planı değiştirilemez.");
  return db.$transaction(async (tx) => {
    await tx.installment.deleteMany({ where: { contractId: id, status: "PLANNED" } });
    const after = await tx.contract.update({
      where: { id },
      data: {
        counterparty: input.counterparty,
        customerId: input.customerId,
        employeeId: input.employeeId,
        quoteId: input.quoteId ?? null,
        title: input.title,
        body,
        startDate: toDate(input.startDate),
        endDate: toDate(input.endDate),
        autoRenew: input.autoRenew,
        noticeDays: input.noticeDays,
        amount: input.amount ?? null,
        currency: input.currency,
        vatRate: input.vatRate,
        billingPeriod: input.billingPeriod,
        ...(can(user, "contracts.read.all") && input.ownerId ? { ownerId: input.ownerId } : {}),
        installments: { create: installmentRows({ ...input, amount: input.amount ?? null, startDate: input.startDate ?? null, endDate: input.endDate ?? null }) },
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { type: _t, template: _tp, customer: _c, employee: _e, quote: _q, owner: _o, installments: _i, ...plain } = before;
    await audit(tx, { userId: user.id, entity: "contract", entityId: id, action: "update", before: { ...plain, body: plain.body.length }, after: { ...after, body: after.body.length } });
    return after;
  });
}

/** Metni şablondan yeniden üretir (taslakta yapılan elle değişiklikler gider). */
export async function rerenderContract(user: CurrentUser, id: string) {
  const c = await loadDraft(user, id);
  if (!c.templateId) throw new ContractRuleError("Bu sözleşme bir şablondan oluşturulmadı.");
  const template = await db.contractTemplate.findUniqueOrThrow({ where: { id: c.templateId } });
  const values = await templateValues({
    number: c.number,
    title: c.title,
    startDate: dayIso(c.startDate),
    endDate: dayIso(c.endDate),
    amount: c.amount != null ? Number(c.amount) : null,
    currency: c.currency,
    billingPeriod: c.billingPeriod,
    customerId: c.customerId,
    employeeId: c.employeeId,
  });
  const { text, missing } = renderTemplate(template.body, values);
  await db.$transaction(async (tx) => {
    await tx.contract.update({ where: { id }, data: { body: text, templateVersion: template.version } });
    await audit(tx, { userId: user.id, entity: "contract", entityId: id, action: "rerender", changes: { templateVersion: template.version, missing } });
  });
  return missing;
}

type Transition = "SEND" | "BACK_TO_DRAFT" | "SIGN" | "TERMINATE" | "EXPIRE";

export async function transitionContract(user: CurrentUser, id: string, t: Transition, opts: { date?: string | null; reason?: string | null } = {}) {
  assertCan(user, "contracts.write");
  const c = await getContract(user, id);
  if (!c) throw new ContractRuleError("Sözleşme bulunamadı.");
  if (c.counterparty === "EMPLOYEE" && !can(user, "contracts.hr")) throw new ForbiddenError();
  const date = toDate(opts.date ?? todayIso());
  let data: Prisma.ContractUpdateInput;
  switch (t) {
    case "SEND":
      if (c.status !== "DRAFT") throw new ContractRuleError("Yalnızca taslak imzaya gönderilebilir.");
      if (!c.body.trim()) throw new ContractRuleError("Sözleşme metni boş.");
      if (/\[eksik: /.test(c.body)) throw new ContractRuleError("Metinde doldurulmamış alanlar var ([eksik: …]). Önce tamamlayın.");
      data = { status: "SENT" };
      break;
    case "BACK_TO_DRAFT":
      if (c.status !== "SENT") throw new ContractRuleError("Yalnızca imzaya gönderilmiş sözleşme taslağa döner.");
      data = { status: "DRAFT" };
      break;
    case "SIGN":
      if (c.status !== "SENT" && c.status !== "DRAFT") throw new ContractRuleError("Bu sözleşme imzalandı olarak işaretlenemez.");
      if (/\[eksik: /.test(c.body)) throw new ContractRuleError("Metinde doldurulmamış alanlar var ([eksik: …]). Önce tamamlayın.");
      data = { status: "SIGNED", signedAt: date };
      break;
    case "TERMINATE":
      if (c.status !== "SIGNED") throw new ContractRuleError("Yalnızca yürürlükteki sözleşme feshedilebilir.");
      data = { status: "TERMINATED", terminatedAt: date, terminationReason: opts.reason ?? null };
      break;
    case "EXPIRE":
      if (c.status !== "SIGNED") throw new ContractRuleError("Yalnızca yürürlükteki sözleşme sona erdirilebilir.");
      data = { status: "EXPIRED" };
      break;
  }
  await db.$transaction(async (tx) => {
    await tx.contract.update({ where: { id }, data });
    if (t === "TERMINATE") {
      // Fesih tarihinden sonraki faturalanmamış taksitler iptal edilir (CRM içi; Paraşüt'e etkisi yok)
      await tx.installment.updateMany({ where: { contractId: id, status: "PLANNED", dueDate: { gt: date! } }, data: { status: "CANCELLED" } });
    }
    await audit(tx, { userId: user.id, entity: "contract", entityId: id, action: t.toLowerCase(), changes: { date: opts.date ?? null, reason: opts.reason ?? null } });
  });
}

export async function setContractArchived(user: CurrentUser, id: string, archived: boolean) {
  assertCan(user, "contracts.write");
  const c = await getContract(user, id);
  if (!c) throw new ContractRuleError("Sözleşme bulunamadı.");
  await db.$transaction(async (tx) => {
    await tx.contract.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId: user.id, entity: "contract", entityId: id, action: archived ? "archive" : "unarchive" });
  });
}


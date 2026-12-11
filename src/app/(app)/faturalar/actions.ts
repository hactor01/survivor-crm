"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { assertCan, ForbiddenError, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import {
  InvoiceRuleError,
  requestInstallmentInvoice,
  requestQuoteInvoice,
  retryInvoiceRequest,
  sendInvoiceRequest,
} from "@/lib/invoices/service";

async function run(back: string, fn: () => Promise<unknown>, info: string) {
  try {
    await fn();
  } catch (err) {
    if (err instanceof InvoiceRuleError || err instanceof ForbiddenError) redirect(`${back}?hata=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath(back);
  redirect(`${back}?bilgi=${encodeURIComponent(info)}`);
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "") || null;

export async function invoiceQuoteAction(quoteId: string, fd: FormData) {
  const user = await requireUser();
  await run(`/teklifler/${quoteId}`, () => requestQuoteInvoice(user, quoteId, str(fd, "issueDate") ?? "", str(fd, "dueDate")), "Fatura Paraşüt'te oluşturulmak üzere kuyruğa alındı. Birkaç saniye içinde durum güncellenir.");
}

export async function invoiceInstallmentAction(contractId: string, installmentId: string, fd: FormData) {
  const user = await requireUser();
  await run(`/sozlesmeler/${contractId}`, () => requestInstallmentInvoice(user, installmentId, str(fd, "issueDate") ?? "", str(fd, "dueDate")), "Taksit faturası Paraşüt'te oluşturulmak üzere kuyruğa alındı.");
}

export async function sendInvoiceAction(requestId: string, back: string) {
  const user = await requireUser();
  await run(back, () => sendInvoiceRequest(user, requestId), "Fatura e-Fatura / e-Arşiv olarak gönderilmek üzere kuyruğa alındı.");
}

export async function retryInvoiceAction(requestId: string, back: string) {
  const user = await requireUser();
  await run(back, () => retryInvoiceRequest(user, requestId), "Yeniden deneniyor.");
}

export async function saveInvoiceSettingsAction(fd: FormData) {
  const user = await requireUser();
  assertCan(user, "settings.manage");
  const sendEnabled = fd.get("sendEnabled") === "on";
  const scenario = fd.get("scenario") === "commercial" ? "commercial" : "basic";
  for (const [key, value] of [["invoices.sendEnabled", sendEnabled], ["invoices.eInvoiceScenario", scenario]] as const) {
    await db.setting.upsert({ where: { key }, create: { key, value: value as Prisma.InputJsonValue }, update: { value: value as Prisma.InputJsonValue } });
  }
  await audit(db, { userId: user.id, entity: "setting", entityId: "invoices", action: "update", changes: { sendEnabled, scenario } });
  revalidatePath("/ayarlar/parasut");
  redirect("/ayarlar/parasut?fatura=1");
}

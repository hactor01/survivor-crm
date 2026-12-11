"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { assertCan, requireUser } from "@/lib/auth/current-user";
import { templateInput } from "@/lib/contracts/schema";
import { db } from "@/lib/db";

export type TemplateState = { error?: string; ok?: string };

export async function saveTemplateAction(id: string | null, _: TemplateState, fd: FormData): Promise<TemplateState> {
  const user = await requireUser();
  assertCan(user, "contracts.templates");
  const parsed = templateInput.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz bilgi" };
  const active = fd.get("active") !== null ? fd.get("active") === "on" : true;
  if (!id) {
    const t = await db.contractTemplate.create({ data: { ...parsed.data, active, createdById: user.id } });
    await audit(db, { userId: user.id, entity: "contract_template", entityId: t.id, action: "create", changes: { name: t.name } });
    redirect(`/ayarlar/sozlesme-sablonlari/${t.id}?kaydedildi=1`);
  }
  const before = await db.contractTemplate.findUniqueOrThrow({ where: { id } });
  const bodyChanged = before.body !== parsed.data.body;
  const after = await db.contractTemplate.update({
    where: { id },
    data: { ...parsed.data, active, version: bodyChanged ? before.version + 1 : before.version },
  });
  await audit(db, { userId: user.id, entity: "contract_template", entityId: id, action: "update", changes: { name: after.name, version: [before.version, after.version], active } });
  revalidatePath("/ayarlar/sozlesme-sablonlari");
  return { ok: bodyChanged ? `Kaydedildi. Şablon sürümü ${after.version} oldu; mevcut sözleşmeler etkilenmez.` : "Kaydedildi." };
}

export async function createTypeAction(fd: FormData) {
  const user = await requireUser();
  assertCan(user, "contracts.templates");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2) return;
  const counterparty = fd.get("counterparty") === "EMPLOYEE" ? "EMPLOYEE" : "CUSTOMER";
  const key = name
    .toLocaleLowerCase("tr")
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!key || (await db.contractType.findUnique({ where: { key } }))) return;
  const t = await db.contractType.create({ data: { key, name, counterparty, isHr: fd.get("isHr") === "on" } });
  await audit(db, { userId: user.id, entity: "contract_type", entityId: t.id, action: "create", changes: { name, counterparty } });
  revalidatePath("/ayarlar/sozlesme-sablonlari");
}

export async function toggleTypeAction(id: string, active: boolean) {
  const user = await requireUser();
  assertCan(user, "contracts.templates");
  await db.contractType.update({ where: { id }, data: { active } });
  await audit(db, { userId: user.id, entity: "contract_type", entityId: id, action: active ? "activate" : "deactivate" });
  revalidatePath("/ayarlar/sozlesme-sablonlari");
}

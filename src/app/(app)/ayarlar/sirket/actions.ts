"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { assertCan, requireUser } from "@/lib/auth/current-user";
import { companyInput, getCompany } from "@/lib/company";
import { db } from "@/lib/db";

export type CompanyState = { ok?: string; error?: string };

const MAX_LOGO = 500 * 1024;

export async function saveCompanyAction(_: CompanyState, fd: FormData): Promise<CompanyState> {
  const user = await requireUser();
  assertCan(user, "settings.manage");
  const parsed = companyInput.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz bilgi" };
  const current = await getCompany();
  let logo = current.logo ?? null;
  const file = fd.get("logo");
  if (fd.get("removeLogo") === "on") logo = null;
  if (file instanceof File && file.size > 0) {
    if (!["image/png", "image/jpeg"].includes(file.type)) return { error: "Logo PNG veya JPG olmalı." };
    if (file.size > MAX_LOGO) return { error: "Logo en fazla 500 KB olabilir." };
    logo = { mime: file.type, base64: Buffer.from(await file.arrayBuffer()).toString("base64") };
  }
  const value = { ...parsed.data, logo } as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "company" }, create: { key: "company", value }, update: { value } });
  await audit(db, { userId: user.id, entity: "setting", entityId: "company", action: "update", changes: { ...parsed.data, logo: logo ? "var" : "yok" } });
  revalidatePath("/ayarlar/sirket");
  return { ok: "Şirket bilgileri kaydedildi." };
}

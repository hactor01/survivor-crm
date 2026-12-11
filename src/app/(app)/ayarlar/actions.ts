"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { assertCan, requireUser } from "@/lib/auth/current-user";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { ALL_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { parasut } from "@/lib/parasut/client";
import { disconnect, getConnection } from "@/lib/parasut/tokens";

// ---------- Paraşüt ----------

export async function startImportAction() {
  const user = await requireUser();
  assertCan(user, "parasut.sync");
  if (!(await getConnection())) redirect("/ayarlar/parasut?hata=baglanti");
  await enqueue(QUEUES.importContacts, { requestedBy: user.id }, "import");
  await audit(db, { userId: user.id, entity: "parasut_connection", entityId: "1", action: "import.start" });
  redirect("/ayarlar/parasut?aktarim=1");
}

export type CheckState = { ok?: string; error?: string };

/** /me ile bağlantıyı ve "Uygulama Entegrasyonları" yetkisini kontrol eder (salt okunur). */
export async function checkConnectionAction(): Promise<CheckState> {
  const user = await requireUser();
  assertCan(user, "parasut.connect");
  try {
    const me = await parasut.me();
    const data = Array.isArray(me.data) ? me.data[0] : me.data;
    const roles = (me.included ?? []).filter((i) => i.type === "user_roles");
    const noAccess = roles.filter((r) => (r.attributes as Record<string, unknown>).third_party_api_access === false);
    const name = (data.attributes as { name?: string; email?: string }).name ?? "";
    if (noAccess.length) {
      return { error: `Bağlantı çalışıyor (${name}) ancak bazı firmalarda "Uygulama Entegrasyonları" yetkisi kapalı. Paraşüt > Ayarlar > Kullanıcılar'dan açın.` };
    }
    return { ok: `Bağlantı çalışıyor. Paraşüt kullanıcısı: ${name}` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function disconnectAction() {
  const user = await requireUser();
  assertCan(user, "parasut.connect");
  await disconnect(); // yalnızca CRM'deki token'ları siler, Paraşüt'te hiçbir şey silinmez
  await audit(db, { userId: user.id, entity: "parasut_connection", entityId: "1", action: "disconnect" });
  revalidatePath("/ayarlar/parasut");
}

// ---------- Senkron hataları ----------

export async function retrySyncErrorAction(id: string) {
  const user = await requireUser();
  assertCan(user, "sync_errors.manage");
  const e = await db.syncError.findUnique({ where: { id } });
  if (!e) return;
  if (e.entityType === "customer") {
    await enqueue(e.jobType as (typeof QUEUES)[keyof typeof QUEUES], { customerId: e.entityId }, e.entityId);
  } else if (e.jobType === QUEUES.importContacts) {
    await enqueue(QUEUES.importContacts, { requestedBy: user.id }, "import");
  } else if (e.entityType === "quote") {
    const job = e.jobType === QUEUES.offerStatus ? QUEUES.offerStatus : QUEUES.pushOffer;
    await enqueue(job, { quoteId: e.entityId }, e.entityId);
  } else if (e.jobType === QUEUES.syncProducts) {
    await enqueue(QUEUES.syncProducts, { requestedBy: user.id }, "products");
  }
  await db.syncError.update({ where: { id }, data: { lastAttemptAt: new Date() } });
  revalidatePath("/ayarlar/senkron-hatalari");
}

export async function resolveSyncErrorAction(id: string) {
  const user = await requireUser();
  assertCan(user, "sync_errors.manage");
  await db.syncError.update({ where: { id }, data: { resolvedAt: new Date() } });
  await audit(db, { userId: user.id, entity: "sync_error", entityId: id, action: "resolve" });
  revalidatePath("/ayarlar/senkron-hatalari");
}

// ---------- Kullanıcılar ----------

export type UserFormState = { error?: string; ok?: string };

const newUserSchema = z.object({
  name: z.string().trim().min(2),
  email: z.email().transform((v) => v.toLowerCase()),
  roleId: z.string().min(1),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalı`),
});

export async function createUserAction(_: UserFormState, fd: FormData): Promise<UserFormState> {
  const user = await requireUser();
  assertCan(user, "users.manage");
  const parsed = newUserSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz bilgi" };
  if (await db.user.findUnique({ where: { email: parsed.data.email } })) return { error: "Bu e-posta ile bir kullanıcı var." };
  const created = await db.user.create({
    data: { name: parsed.data.name, email: parsed.data.email, roleId: parsed.data.roleId, passwordHash: await hashPassword(parsed.data.password) },
  });
  await audit(db, { userId: user.id, entity: "user", entityId: created.id, action: "create", changes: { email: created.email, roleId: created.roleId } });
  revalidatePath("/ayarlar/kullanicilar");
  return { ok: `${created.name} eklendi.` };
}

export async function updateUserAction(userId: string, fd: FormData) {
  const user = await requireUser();
  assertCan(user, "users.manage");
  const roleId = String(fd.get("roleId") ?? "");
  const active = fd.get("active") === "on";
  const password = String(fd.get("password") ?? "");
  if (userId === user.id && !active) return; // kendini devre dışı bırakamaz
  const before = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const after = await db.user.update({
    where: { id: userId },
    data: {
      roleId: roleId || before.roleId,
      active,
      ...(password.length >= MIN_PASSWORD_LENGTH ? { passwordHash: await hashPassword(password) } : {}),
    },
  });
  if (!active) await db.session.deleteMany({ where: { userId } });
  await audit(db, {
    userId: user.id,
    entity: "user",
    entityId: userId,
    action: "update",
    changes: {
      roleId: [before.roleId, after.roleId],
      active: [before.active, after.active],
      ...(password.length >= MIN_PASSWORD_LENGTH ? { password: "değiştirildi" } : {}),
    },
  });
  revalidatePath("/ayarlar/kullanicilar");
}

export async function updateRolePermissionsAction(roleId: string, fd: FormData) {
  const user = await requireUser();
  assertCan(user, "users.manage");
  const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
  let perms = ALL_PERMISSIONS.filter((p) => fd.get(p) === "on");
  // Yönetici rolü yönetim yetkisini kaybetmesin, aksi halde kimse geri açamaz.
  if (role.key === "yonetici" && !perms.includes("users.manage")) perms = [...perms, "users.manage" as Permission];
  const before = await db.rolePermission.findMany({ where: { roleId } });
  await db.$transaction([
    db.rolePermission.deleteMany({ where: { roleId } }),
    db.rolePermission.createMany({ data: perms.map((permission) => ({ roleId, permission })) }),
  ]);
  await audit(db, {
    userId: user.id,
    entity: "role",
    entityId: roleId,
    action: "permissions",
    changes: { before: before.map((p) => p.permission), after: perms },
  });
  revalidatePath("/ayarlar/kullanicilar");
}

export async function createRoleAction(fd: FormData) {
  const user = await requireUser();
  assertCan(user, "users.manage");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2) return;
  const key = name
    .toLocaleLowerCase("tr")
    .replace(/[ç]/g, "c").replace(/[ğ]/g, "g").replace(/[ı]/g, "i").replace(/[ö]/g, "o").replace(/[ş]/g, "s").replace(/[ü]/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (await db.role.findUnique({ where: { key } })) return;
  const role = await db.role.create({ data: { key, name } });
  await audit(db, { userId: user.id, entity: "role", entityId: role.id, action: "create", changes: { name } });
  revalidatePath("/ayarlar/kullanicilar");
}

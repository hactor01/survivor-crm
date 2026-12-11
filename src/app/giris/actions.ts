"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { db } from "@/lib/db";

export type LoginState = { error?: string };

const schema = z.object({ email: z.email(), password: z.string().min(1) });

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ email: String(formData.get("email") ?? "").trim().toLowerCase(), password: formData.get("password") });
  if (!parsed.success) return { error: "E-posta ve şifre girin." };

  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  // Kullanıcı yoksa da aynı sürede yanıt vermek için sahte bir karşılaştırma yapılır.
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!user || !ok || !user.active) return { error: "E-posta veya şifre hatalı." };

  await createSession(user.id);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(db, { userId: user.id, entity: "user", entityId: user.id, action: "login" });
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/giris");
}

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSessionUserId } from "./session";
import { hasPermission, type Permission } from "./permissions";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  roleKey: string;
  roleName: string;
  permissions: string[];
};

/** Oturumdaki kullanıcıyı getirir; istek başına bir kez sorgular. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const userId = await readSessionUserId();
  if (!userId) return null;
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { role: { include: { permissions: true } } },
  });
  if (!user || !user.active) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roleKey: user.role.key,
    roleName: user.role.name,
    permissions: user.role.permissions.map((p) => p.permission),
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/giris");
  return user;
}

export class ForbiddenError extends Error {
  constructor(message = "Bu işlem için yetkiniz yok.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function can(user: CurrentUser, p: Permission) {
  return hasPermission(user.permissions, p);
}

export function assertCan(user: CurrentUser, p: Permission) {
  if (!can(user, p)) throw new ForbiddenError();
}

/** Sayfa düzeyinde: yetki yoksa ana sayfaya döner. */
export async function requirePermission(p: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user, p)) redirect("/?yetki=yok");
  return user;
}

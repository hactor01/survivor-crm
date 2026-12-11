import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

/** Aynı kayıt için açık bir hata varsa deneme sayısını artırır, yoksa yenisini açar. */
export async function recordSyncError(e: {
  jobType: string;
  entityType: string;
  entityId: string;
  message: string;
  payload?: Prisma.InputJsonValue;
}) {
  const open = await db.syncError.findFirst({
    where: { jobType: e.jobType, entityType: e.entityType, entityId: e.entityId, resolvedAt: null },
  });
  if (open) {
    await db.syncError.update({
      where: { id: open.id },
      data: { message: e.message.slice(0, 2000), attempts: { increment: 1 }, lastAttemptAt: new Date(), payload: e.payload },
    });
  } else {
    await db.syncError.create({
      data: { ...e, message: e.message.slice(0, 2000) },
    });
  }
}

export async function resolveSyncErrors(entityType: string, entityId: string) {
  await db.syncError.updateMany({
    where: { entityType, entityId, resolvedAt: null },
    data: { resolvedAt: new Date() },
  });
}

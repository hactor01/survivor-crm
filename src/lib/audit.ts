import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient | typeof db;

const SKIP = new Set(["updatedAt", "createdAt"]);

function normalize(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === "object" && "toFixed" in (v as object)) return String(v); // Decimal
  return v ?? null;
}

/** İki kayıt arasındaki değişen alanları {alan: [eski, yeni]} biçiminde döner. */
export function diff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Record<string, [unknown, unknown]> {
  const out: Record<string, [unknown, unknown]> = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    if (SKIP.has(k)) continue;
    const a = normalize(before?.[k]);
    const b = normalize(after?.[k]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = [a, b];
  }
  return out;
}

export async function audit(
  tx: Tx,
  entry: {
    userId: string | null;
    entity: string;
    entityId: string;
    action: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    changes?: Prisma.InputJsonValue;
  },
) {
  const changes =
    entry.changes ??
    (entry.before !== undefined || entry.after !== undefined
      ? (diff(entry.before ?? null, entry.after ?? null) as Prisma.InputJsonValue)
      : undefined);
  await tx.auditLog.create({
    data: {
      userId: entry.userId,
      entity: entry.entity,
      entityId: entry.entityId,
      action: entry.action,
      changes,
    },
  });
}

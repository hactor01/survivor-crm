import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient | typeof db;

/** Yıl bazlı, eşzamanlı isteklerde çakışmayan belge numarası: TKL-2026-0001 */
export async function nextNumber(tx: Tx, prefix: string, date = new Date()): Promise<string> {
  const year = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Istanbul" }).format(date));
  const rows = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "number_sequences" ("key", "year", "last") VALUES (${prefix}, ${year}, 1)
    ON CONFLICT ("key", "year") DO UPDATE SET "last" = "number_sequences"."last" + 1
    RETURNING "last"`;
  return `${prefix}-${year}-${String(rows[0].last).padStart(4, "0")}`;
}

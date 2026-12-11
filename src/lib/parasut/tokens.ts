import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { ParasutNotConnectedError } from "./errors";
import { refreshAccessToken, type TokenResponse } from "./oauth";

/** Access token bitmeden bu kadar önce yenilenir. */
const REFRESH_MARGIN_MS = 30_000;
/** İki süreç aynı anda yenilemesin diye PostgreSQL advisory lock anahtarı. */
const LOCK_KEY = 728_301;

export async function saveTokens(
  t: TokenResponse,
  meta: { userId?: string | null; email?: string | null } = {},
) {
  const now = new Date();
  const data = {
    companyId: env().PARASUT_COMPANY_ID,
    accessTokenEnc: encrypt(t.access_token),
    refreshTokenEnc: encrypt(t.refresh_token),
    accessExpiresAt: new Date(now.getTime() + t.expires_in * 1000),
    refreshedAt: now,
  };
  await db.parasutConnection.upsert({
    where: { id: 1 },
    create: { id: 1, ...data, connectedById: meta.userId ?? null, connectedEmail: meta.email ?? null },
    update: {
      ...data,
      ...(meta.userId !== undefined ? { connectedById: meta.userId, connectedEmail: meta.email ?? null, connectedAt: now } : {}),
    },
  });
}

export async function getConnection() {
  return db.parasutConnection.findUnique({ where: { id: 1 } });
}

/** Geçerli bir access token döner; gerekirse refresh token ile yeniler. */
export async function getAccessToken(opts: { forceRefresh?: boolean } = {}): Promise<string> {
  const conn = await getConnection();
  if (!conn) throw new ParasutNotConnectedError();
  if (!opts.forceRefresh && conn.accessExpiresAt.getTime() - Date.now() > REFRESH_MARGIN_MS) {
    return decrypt(conn.accessTokenEnc);
  }

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
      // Kilidi beklerken başka bir süreç yenilemiş olabilir.
      const fresh = await tx.parasutConnection.findUnique({ where: { id: 1 } });
      if (!fresh) throw new ParasutNotConnectedError();
      if (
        fresh.updatedAt > conn.updatedAt &&
        fresh.accessExpiresAt.getTime() - Date.now() > REFRESH_MARGIN_MS
      ) {
        return decrypt(fresh.accessTokenEnc);
      }
      const t = await refreshAccessToken(decrypt(fresh.refreshTokenEnc));
      const now = new Date();
      await tx.parasutConnection.update({
        where: { id: 1 },
        data: {
          accessTokenEnc: encrypt(t.access_token),
          // Paraşüt yeni refresh token dönerse onu sakla
          refreshTokenEnc: encrypt(t.refresh_token || decrypt(fresh.refreshTokenEnc)),
          accessExpiresAt: new Date(now.getTime() + t.expires_in * 1000),
          refreshedAt: now,
        },
      });
      return t.access_token;
    },
    { timeout: 30_000 },
  );
}

export async function disconnect() {
  await db.parasutConnection.deleteMany({});
}

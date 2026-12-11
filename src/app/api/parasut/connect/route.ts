import { NextResponse } from "next/server";
import { can, getCurrentUser } from "@/lib/auth/current-user";
import { randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { buildAuthorizeUrl, createPkcePair } from "@/lib/parasut/oauth";

/** "Paraşüt Hesabımı Bağla": PKCE çifti üretir ve kullanıcıyı Paraşüt girişine yönlendirir. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user, "parasut.connect")) {
    return NextResponse.redirect(new URL("/?yetki=yok", env().APP_URL));
  }
  if (!env().PARASUT_CLIENT_ID || !env().PARASUT_CLIENT_SECRET) {
    return NextResponse.redirect(new URL("/ayarlar/parasut?hata=ayar", env().APP_URL));
  }
  const state = randomToken(24);
  const { codeVerifier, codeChallenge } = createPkcePair();
  // 15 dakikadan eski, yarım kalmış denemeleri temizle
  await db.oAuthState.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 15 * 60_000) } } });
  await db.oAuthState.create({ data: { state, codeVerifier, userId: user.id } });
  return NextResponse.redirect(buildAuthorizeUrl(state, codeChallenge));
}

import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { can, getCurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { exchangeCode } from "@/lib/parasut/oauth";
import { saveTokens } from "@/lib/parasut/tokens";

function back(query: string) {
  return NextResponse.redirect(new URL(`/ayarlar/parasut?${query}`, env().APP_URL));
}

/** Paraşüt yetkilendirmesinden dönüş: state'i doğrular, kodu token'a çevirir, şifreli saklar. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user, "parasut.connect")) return back("hata=yetki");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");
  if (error) return back(`hata=${encodeURIComponent(error)}`);
  if (!code || !state) return back("hata=eksik");

  const saved = await db.oAuthState.findUnique({ where: { state } });
  if (saved) await db.oAuthState.delete({ where: { state } });
  // CSRF koruması: state bu kullanıcıya ait ve 15 dakikadan yeni olmalı
  if (!saved || saved.userId !== user.id || Date.now() - saved.createdAt.getTime() > 15 * 60_000) {
    return back("hata=state");
  }

  try {
    const tokens = await exchangeCode(code, saved.codeVerifier);
    await saveTokens(tokens, { userId: user.id, email: user.email });
    await audit(db, { userId: user.id, entity: "parasut_connection", entityId: "1", action: "connect" });
  } catch (err) {
    console.error("Paraşüt token değişimi başarısız", err);
    return back("hata=token");
  }
  return back("baglandi=1");
}

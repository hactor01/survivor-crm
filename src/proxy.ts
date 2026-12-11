import { NextResponse, type NextRequest } from "next/server";

/**
 * İyimser kontrol: oturum çerezi yoksa giriş sayfasına yönlendirir.
 * Asıl yetki kontrolü sunucu tarafında (requireUser / assertCan) yapılır.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("crm_session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!giris|_next/static|_next/image|favicon.ico).*)"],
};

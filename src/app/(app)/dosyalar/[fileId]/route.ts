import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getContract } from "@/lib/contracts/service";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/files";

/** Belge indirme: dosyanın bağlı olduğu kaydı görme yetkisi gerekir. */
export async function GET(req: Request, ctx: RouteContext<"/dosyalar/[fileId]">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/giris", req.url));
  const { fileId } = await ctx.params;
  const f = await db.storedFile.findUnique({ where: { id: fileId } });
  if (!f) return new NextResponse("Bulunamadı", { status: 404 });
  const allowed = f.entityType === "contract" ? !!(await getContract(user, f.entityId)) : false;
  if (!allowed) return new NextResponse("Bulunamadı", { status: 404 });
  const buf = await readStoredFile(f.storageKey);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": `${f.mime === "application/pdf" || f.mime.startsWith("image/") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

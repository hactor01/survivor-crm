import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getCompany } from "@/lib/company";
import { renderTextPdf } from "@/lib/pdf/text";
import { getContract } from "@/lib/contracts/service";
import { formatDate } from "@/lib/format";

export async function GET(req: Request, ctx: RouteContext<"/sozlesmeler/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/giris", req.url));
  const { id } = await ctx.params;
  const c = await getContract(user, id);
  if (!c) return new NextResponse("Sözleşme bulunamadı", { status: 404 });
  const pdf = await renderTextPdf(
    {
      heading: c.type.name.toLocaleUpperCase("tr"),
      meta: [`No: ${c.number}`, c.startDate ? `Başlangıç: ${formatDate(c.startDate)}` : "", c.endDate ? `Bitiş: ${formatDate(c.endDate)}` : ""].filter(Boolean),
      title: c.title,
      body: c.body || "(Metin henüz yok)",
      footerRef: c.number,
      draft: c.status === "DRAFT",
    },
    await getCompany(),
  );
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${c.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
}

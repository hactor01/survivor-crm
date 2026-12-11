import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getCompany } from "@/lib/company";
import { db } from "@/lib/db";
import { renderQuotePdf, type QuotePdfData } from "@/lib/quotes/pdf";
import { getQuote } from "@/lib/quotes/service";

export async function GET(req: Request, ctx: RouteContext<"/teklifler/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/giris", req.url));
  const { id } = await ctx.params;
  const q = await getQuote(user, id);
  if (!q) return new NextResponse("Teklif bulunamadı", { status: 404 });

  const revParam = new URL(req.url).searchParams.get("rev");
  let data: QuotePdfData;
  if (revParam) {
    const rev = await db.quoteRevision.findUnique({ where: { quoteId_revision: { quoteId: q.id, revision: Number(revParam) } } });
    if (!rev) return new NextResponse("Revizyon bulunamadı", { status: 404 });
    data = { ...(rev.snapshot as unknown as QuotePdfData), ownerName: q.owner?.name, ownerEmail: q.owner?.email };
  } else {
    data = {
      number: q.number,
      revision: q.currentRevision,
      title: q.title,
      issueDate: q.issueDate.toISOString().slice(0, 10),
      validUntil: q.validUntil?.toISOString().slice(0, 10) ?? null,
      currency: q.currency,
      exchangeRate: q.exchangeRate?.toString() ?? null,
      notes: q.notes,
      customer: q.customer,
      ownerName: q.owner?.name,
      ownerEmail: q.owner?.email,
      items: q.items.map((i) => ({
        description: i.description,
        quantity: i.quantity.toString(),
        unit: i.unit,
        unitPrice: i.unitPrice.toString(),
        discountType: i.discountType,
        discountValue: i.discountValue?.toString() ?? null,
        vatRate: i.vatRate.toString(),
        lineNet: i.lineNet.toString(),
      })),
    };
  }
  const pdf = await renderQuotePdf(data, await getCompany());
  const name = `${data.number}${data.revision > 1 ? `-R${data.revision}` : ""}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

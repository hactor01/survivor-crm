import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { getQuote } from "@/lib/quotes/service";
import { editorData } from "../../editor-data";
import { QuoteEditor } from "../../quote-editor";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function EditQuotePage(props: PageProps<"/teklifler/[id]/duzenle">) {
  const user = await requireUser();
  const { id } = await props.params;
  const q = await getQuote(user, id);
  if (!q) notFound();
  if (!can(user, "quotes.write") || q.status !== "DRAFT" || q.invoicedAt || q.archivedAt) redirect(`/teklifler/${id}`);
  const { customers, products, owners } = await editorData(
    user,
    q.items.map((i) => i.productId).filter((x): x is string => !!x),
    q.customerId,
  );
  return (
    <div className="max-w-5xl">
      <PageHeader title={`${q.number} düzenle`} description={`Revizyon ${q.currentRevision}`} />
      <QuoteEditor
        quoteId={q.id}
        customers={customers}
        products={products}
        owners={owners}
        initial={{
          customerId: q.customerId,
          title: q.title,
          issueDate: day(q.issueDate),
          validUntil: day(q.validUntil),
          currency: q.currency,
          exchangeRate: q.exchangeRate?.toString() ?? "",
          exchangeRateSource: (q.exchangeRateSource as "parasut" | "manual" | null) ?? "",
          notes: q.notes ?? "",
          internalNotes: q.internalNotes ?? "",
          ownerId: q.ownerId ?? "",
          items: q.items.map((i) => ({
            productId: i.productId,
            description: i.description,
            quantity: i.quantity.toString(),
            unit: i.unit ?? "",
            unitPrice: i.unitPrice.toString(),
            discountType: i.discountType ?? "",
            discountValue: i.discountValue?.toString() ?? "",
            vatRate: String(Number(i.vatRate)),
          })),
        }}
      />
    </div>
  );
}

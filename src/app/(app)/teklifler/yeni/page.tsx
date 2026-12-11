import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { getCompany } from "@/lib/company";
import { editorData, todayIstanbul } from "../editor-data";
import { QuoteEditor } from "../quote-editor";

export default async function NewQuotePage(props: PageProps<"/teklifler/yeni">) {
  const user = await requireUser();
  if (!can(user, "quotes.write")) redirect("/teklifler?yetki=yok");
  const sp = await props.searchParams;
  const { customers, products, owners } = await editorData(user);
  const customerId = typeof sp.musteri === "string" && customers.some((c) => c.id === sp.musteri) ? sp.musteri : "";
  const today = todayIstanbul();
  const valid = new Date(`${today}T00:00:00Z`);
  valid.setUTCDate(valid.getUTCDate() + 15);
  return (
    <div className="max-w-5xl">
      <PageHeader title="Yeni teklif" description="Numara kaydedince verilir. Teklif 'Gönderildi' olarak işaretlenince Paraşüt'e kopyalanır." />
      <QuoteEditor
        quoteId={null}
        customers={customers}
        products={products}
        owners={owners}
        initial={{
          customerId,
          title: "",
          issueDate: today,
          validUntil: valid.toISOString().slice(0, 10),
          currency: "TRL",
          exchangeRate: "",
          exchangeRateSource: "",
          notes: (await getCompany()).quoteDefaultNotes,
          internalNotes: "",
          ownerId: "",
          items: [],
        }}
      />
    </div>
  );
}

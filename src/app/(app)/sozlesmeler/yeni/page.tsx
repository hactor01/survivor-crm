import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { ContractForm } from "../contract-form";
import { contractFormOptions } from "../form-options";

export default async function NewContractPage(props: PageProps<"/sozlesmeler/yeni">) {
  const user = await requireUser();
  if (!can(user, "contracts.write")) redirect("/sozlesmeler?yetki=yok");
  const sp = await props.searchParams;
  const options = await contractFormOptions(user);
  const quote = typeof sp.teklif === "string" ? await db.quote.findUnique({ where: { id: sp.teklif } }) : null;
  const customerId = quote?.customerId ?? (typeof sp.musteri === "string" ? sp.musteri : "");
  return (
    <div className="max-w-5xl">
      <PageHeader title="Yeni sözleşme" description="Numara kaydedince verilir. Metin seçilen şablondan doldurulur; sonra düzenleyebilirsiniz." />
      <ContractForm
        contractId={null}
        options={options}
        initial={{
          typeId: "",
          templateId: "",
          counterparty: "CUSTOMER",
          customerId: options.customers.some((c) => c.id === customerId) ? customerId : "",
          employeeId: "",
          quoteId: quote && options.quotes.some((q) => q.id === quote.id) ? quote.id : "",
          title: quote ? quote.title : "",
          startDate: "",
          endDate: "",
          autoRenew: false,
          noticeDays: "30",
          amount: "",
          currency: quote?.currency ?? "TRL",
          vatRate: "20",
          billingPeriod: "NONE",
          ownerId: "",
        }}
      />
    </div>
  );
}

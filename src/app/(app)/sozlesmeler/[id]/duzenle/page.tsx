import { notFound, redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { getContract } from "@/lib/contracts/service";
import { rerenderAction } from "../../actions";
import { ContractForm } from "../../contract-form";
import { contractFormOptions } from "../../form-options";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function EditContractPage(props: PageProps<"/sozlesmeler/[id]/duzenle">) {
  const user = await requireUser();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const c = await getContract(user, id);
  if (!c) notFound();
  if (!can(user, "contracts.write") || c.status !== "DRAFT") redirect(`/sozlesmeler/${id}`);
  const options = await contractFormOptions(user, c.customerId);
  return (
    <div className="max-w-5xl">
      <PageHeader
        title={`${c.number} düzenle`}
        description={c.type.name}
        actions={
          c.templateId ? (
            <form action={rerenderAction.bind(null, c.id)}>
              <ConfirmSubmit message="Metin şablondan yeniden oluşturulsun mu? Metinde elle yaptığınız değişiklikler kaybolur. (Önce diğer alanları kaydedin.)">
                Metni şablondan yenile
              </ConfirmSubmit>
            </form>
          ) : null
        }
      />
      {typeof sp.eksik === "string" && <Notice tone="warn">Metin yenilendi. Doldurulamayan alanlar: {sp.eksik.split(",").join(", ")}</Notice>}
      {sp.yenilendi && <Notice tone="ok">Metin şablondan yenilendi.</Notice>}
      <ContractForm
        contractId={c.id}
        options={options}
        initial={{
          typeId: c.typeId,
          templateId: c.templateId ?? "",
          counterparty: c.counterparty,
          customerId: c.customerId ?? "",
          employeeId: c.employeeId ?? "",
          quoteId: c.quoteId ?? "",
          title: c.title,
          startDate: day(c.startDate),
          endDate: day(c.endDate),
          autoRenew: c.autoRenew,
          noticeDays: String(c.noticeDays),
          amount: c.amount?.toString() ?? "",
          currency: c.currency,
          vatRate: String(Number(c.vatRate)),
          billingPeriod: c.billingPeriod,
          ownerId: c.ownerId ?? "",
          body: c.body,
        }}
      />
    </div>
  );
}

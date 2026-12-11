import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth/current-user";
import { getCustomer } from "@/lib/customers/service";
import { CustomerForm } from "../../customer-form";
import { ownerOptions } from "../../owners";

export default async function EditCustomerPage(props: PageProps<"/musteriler/[id]/duzenle">) {
  const user = await requirePermission("customers.write");
  const { id } = await props.params;
  const c = await getCustomer(user, id);
  if (!c || c.anonymizedAt) notFound();
  return (
    <div className="max-w-4xl">
      <PageHeader title={`${c.title} · düzenle`} />
      <CustomerForm id={c.id} owners={await ownerOptions(user)} initial={c} />
    </div>
  );
}

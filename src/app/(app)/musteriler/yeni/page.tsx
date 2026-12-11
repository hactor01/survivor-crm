import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth/current-user";
import { CustomerForm } from "../customer-form";
import { ownerOptions } from "../owners";

export default async function NewCustomerPage() {
  const user = await requirePermission("customers.write");
  return (
    <div className="max-w-4xl">
      <PageHeader title="Yeni müşteri" description="Kaydedince, Paraşüt'e yazma açıksa cari otomatik oluşturulur veya VKN ile eşleştirilir." />
      <CustomerForm id={null} owners={await ownerOptions(user)} initial={{ ownerId: user.id }} />
    </div>
  );
}

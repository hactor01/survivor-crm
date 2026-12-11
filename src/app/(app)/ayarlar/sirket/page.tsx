import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { getCompany } from "@/lib/company";
import { CompanyForm } from "./company-form";

export default async function CompanyPage() {
  const user = await requireUser();
  if (!can(user, "settings.manage")) redirect("/?yetki=yok");
  return (
    <div className="max-w-3xl">
      <PageHeader title="Şirket bilgileri" description="Teklif PDF'lerinin başlığında ve alt bilgisinde kullanılır." />
      <CompanyForm initial={await getCompany()} />
    </div>
  );
}

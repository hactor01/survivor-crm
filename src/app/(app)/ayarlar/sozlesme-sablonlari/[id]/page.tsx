import { notFound, redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { TemplateForm } from "../template-form";

export default async function TemplateEditPage(props: PageProps<"/ayarlar/sozlesme-sablonlari/[id]">) {
  const user = await requireUser();
  if (!can(user, "contracts.templates")) redirect("/?yetki=yok");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const [t, types] = await Promise.all([db.contractTemplate.findUnique({ where: { id } }), db.contractType.findMany({ orderBy: { name: "asc" } })]);
  if (!t) notFound();
  return (
    <div className="space-y-4">
      <PageHeader title={t.name} description={`Sürüm ${t.version}`} />
      {sp.kaydedildi && <Notice tone="ok">Şablon oluşturuldu.</Notice>}
      <TemplateForm id={t.id} types={types} initial={{ typeId: t.typeId, name: t.name, body: t.body, active: t.active }} />
    </div>
  );
}

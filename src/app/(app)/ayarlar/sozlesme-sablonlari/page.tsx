import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { createTypeAction, toggleTypeAction } from "./actions";
import { TemplateForm } from "./template-form";

export default async function TemplatesPage(props: PageProps<"/ayarlar/sozlesme-sablonlari">) {
  const user = await requireUser();
  if (!can(user, "contracts.templates")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const types = await db.contractType.findMany({
    include: { templates: { orderBy: { name: "asc" } }, _count: { select: { contracts: true } } },
    orderBy: { name: "asc" },
  });
  const creating = sp.yeni === "1";
  return (
    <div className="space-y-6">
      <PageHeader
        title="Sözleşme türleri ve şablonları"
        description="Şablon değiştiğinde sürümü artar; önceden hazırlanmış sözleşmelerin metni değişmez."
        actions={!creating ? <Link href="?yeni=1" className="btn">Yeni şablon</Link> : null}
      />
      {creating && (
        <TemplateForm
          id={null}
          types={types.filter((t) => t.active)}
          initial={{ typeId: typeof sp.tur === "string" ? sp.tur : "", name: "", body: "", active: true }}
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {types.map((t) => (
          <section key={t.id} className="card space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{t.name}</h2>
              <div className="flex items-center gap-2">
                {t.isHr && <Badge tone="amber">İK</Badge>}
                <Badge>{t.counterparty === "EMPLOYEE" ? "Çalışan" : "Müşteri"}</Badge>
                {!t.active && <Badge tone="red">Pasif</Badge>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t._count.contracts} sözleşme</p>
            <ul className="space-y-1 text-sm">
              {t.templates.map((tp) => (
                <li key={tp.id} className="flex justify-between">
                  <Link href={`/ayarlar/sozlesme-sablonlari/${tp.id}`} className="link">{tp.name}</Link>
                  <span className="text-xs text-muted-foreground">s{tp.version} · {formatDate(tp.updatedAt)}{tp.active ? "" : " · pasif"}</span>
                </li>
              ))}
              {t.templates.length === 0 && <li className="text-muted-foreground">Şablon yok.</li>}
            </ul>
            <div className="flex gap-2">
              <Link href={`?yeni=1&tur=${t.id}`} className="btn-secondary">Şablon ekle</Link>
              <form action={toggleTypeAction.bind(null, t.id, !t.active)}>
                <SubmitButton className="btn-secondary">{t.active ? "Pasifleştir" : "Etkinleştir"}</SubmitButton>
              </form>
            </div>
          </section>
        ))}
      </div>
      <form action={createTypeAction} className="card flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="type-name">Yeni sözleşme türü</label>
          <input id="type-name" name="name" className="input" placeholder="ör. Bakım anlaşması" required minLength={2} />
        </div>
        <div>
          <label className="label" htmlFor="type-cp">Karşı taraf</label>
          <select id="type-cp" name="counterparty" className="input">
            <option value="CUSTOMER">Müşteri</option>
            <option value="EMPLOYEE">Çalışan</option>
          </select>
        </div>
        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" name="isHr" /> İK sözleşmesi</label>
        <SubmitButton className="btn-secondary">Tür ekle</SubmitButton>
      </form>
    </div>
  );
}

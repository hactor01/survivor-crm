import { redirect } from "next/navigation";
import { Badge } from "@/components/badges";
import { Notice, PageHeader } from "@/components/page-header";
import { ConfirmSubmit } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { completeDeletionAction, rejectDeletionAction } from "../../musteriler/actions";

const STATUS: Record<string, [string, "amber" | "green" | "zinc"]> = {
  PENDING: ["Bekliyor", "amber"],
  COMPLETED: ["Tamamlandı", "green"],
  REJECTED: ["Reddedildi", "zinc"],
};

export default async function KvkkPage() {
  const user = await requireUser();
  if (!can(user, "kvkk.manage")) redirect("/?yetki=yok");
  const requests = await db.dataDeletionRequest.findMany({
    include: { customer: { select: { id: true, title: true, anonymizedAt: true } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
  const userIds = [...new Set(requests.map((r) => r.requestedById))];
  const users = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));

  return (
    <div className="space-y-4">
      <PageHeader title="KVKK silme talepleri" description="Müşteri kartından açılan veri silme talepleri." />
      <Notice tone="info">
        Talep tamamlandığında müşterinin CRM&apos;deki kişisel verileri anonimleştirilir (ad, iletişim, yetkili kişiler, TCKN).
        Paraşüt&apos;teki cari ve faturalar silinmez; yasal saklama süresi boyunca Paraşüt&apos;te kalır.
      </Notice>
      {requests.length === 0 ? (
        <Notice tone="ok">Talep yok.</Notice>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Müşteri</th>
                <th>Talep eden</th>
                <th>Gerekçe</th>
                <th>Tarih</th>
                <th>Durum</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => {
                const [label, tone] = STATUS[r.status];
                return (
                  <tr key={r.id}>
                    <td><a className="text-sky-700 underline" href={`/musteriler/${r.customer.id}`}>{r.customer.title}</a></td>
                    <td>{users.get(r.requestedById) ?? "—"}</td>
                    <td className="max-w-xs text-sm">{r.reason ?? "—"}</td>
                    <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td className="whitespace-nowrap">
                      {r.status === "PENDING" && (
                        <div className="flex gap-2">
                          <form action={completeDeletionAction.bind(null, r.id)}>
                            <ConfirmSubmit className="btn-danger" message="Müşterinin CRM'deki kişisel verileri anonimleştirilecek. Bu işlem geri alınamaz. Paraşüt etkilenmez. Devam edilsin mi?">
                              Anonimleştir
                            </ConfirmSubmit>
                          </form>
                          <form action={rejectDeletionAction.bind(null, r.id)}>
                            <ConfirmSubmit message="Talep reddedilsin mi?">Reddet</ConfirmSubmit>
                          </form>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

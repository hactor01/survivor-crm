import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";

const PAGE_SIZE = 50;

const ENTITY_LABELS: Record<string, string> = {
  customer: "Müşteri",
  contact_person: "Yetkili kişi",
  user: "Kullanıcı",
  role: "Rol",
  parasut_connection: "Paraşüt bağlantısı",
  sync_error: "Senkron hatası",
  data_deletion_request: "KVKK talebi",
};

export default async function AuditPage(props: PageProps<"/ayarlar/kayitlar">) {
  const user = await requireUser();
  if (!can(user, "audit.read")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const page = Math.max(1, Number(sp.sayfa) || 1);
  const entity = typeof sp.tur === "string" && sp.tur ? sp.tur : undefined;
  const where = entity ? { entity } : {};
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.auditLog.count({ where }),
  ]);
  const userIds = [...new Set(rows.map((r) => r.userId).filter((x): x is string => !!x))];
  const users = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (p: number) => `?${new URLSearchParams({ ...(entity ? { tur: entity } : {}), sayfa: String(p) })}`;

  return (
    <div className="space-y-4">
      <PageHeader title="Değişiklik kayıtları" description="Kim, neyi, ne zaman değiştirdi. Kayıtlar silinemez." />
      <form className="flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="tur">Kayıt türü</label>
          <select id="tur" name="tur" defaultValue={entity ?? ""} className="input">
            <option value="">Tümü</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <button className="btn-secondary">Filtrele</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Zaman</th>
              <th>Kullanıcı</th>
              <th>Kayıt</th>
              <th>İşlem</th>
              <th>Değişiklik</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)}>
                <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                <td>{r.userId ? users.get(r.userId) ?? "—" : "Sistem"}</td>
                <td className="whitespace-nowrap">
                  {r.entity === "customer" ? (
                    <a className="text-sky-700 underline" href={`/musteriler/${r.entityId}`}>{ENTITY_LABELS[r.entity]}</a>
                  ) : (
                    ENTITY_LABELS[r.entity] ?? r.entity
                  )}
                </td>
                <td>{r.action}</td>
                <td className="max-w-lg">
                  {r.changes ? <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(r.changes, null, 1)}</pre> : "—"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="text-zinc-500">Kayıt yok.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center gap-2 text-sm">
          {page > 1 && <a className="btn-secondary" href={qs(page - 1)}>Önceki</a>}
          <span>{page} / {pages}</span>
          {page < pages && <a className="btn-secondary" href={qs(page + 1)}>Sonraki</a>}
        </div>
      )}
    </div>
  );
}

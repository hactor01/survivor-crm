import { redirect } from "next/navigation";
import { Badge } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { ALL_PERMISSIONS, PERMISSIONS } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { createRoleAction, updateRolePermissionsAction, updateUserAction } from "../actions";
import { NewUserForm } from "./new-user-form";

export default async function UsersPage() {
  const me = await requireUser();
  if (!can(me, "users.manage")) redirect("/?yetki=yok");
  const [users, roles] = await Promise.all([
    db.user.findMany({ include: { role: true }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.role.findMany({ include: { permissions: true, _count: { select: { users: true } } }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Kullanıcılar ve roller" description={`${users.filter((u) => u.active).length} aktif kullanıcı · ${roles.length} rol`} />

      <section className="card space-y-3">
        <h2 className="font-semibold">Yeni kullanıcı</h2>
        <NewUserForm roles={roles.map((r) => ({ id: r.id, name: r.name }))} minLength={MIN_PASSWORD_LENGTH} />
      </section>

      <section className="card overflow-x-auto p-0">
        <h2 className="p-4 font-semibold">Kullanıcılar</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Ad</th>
              <th>E-posta</th>
              <th>Son giriş</th>
              <th>Rol / durum / yeni şifre</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  {u.name} {!u.active && <Badge tone="red">Pasif</Badge>}
                </td>
                <td>{u.email}</td>
                <td className="whitespace-nowrap">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}</td>
                <td>
                  <form action={updateUserAction.bind(null, u.id)} className="flex flex-wrap items-center gap-2">
                    <select name="roleId" defaultValue={u.roleId} className="input w-36" aria-label="Rol">
                      {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                    <label className="flex items-center gap-1 text-sm">
                      <input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === me.id} /> Aktif
                    </label>
                    {u.id === me.id && <input type="hidden" name="active" value="on" />}
                    <input
                      type="password"
                      name="password"
                      placeholder="Yeni şifre (isteğe bağlı)"
                      minLength={MIN_PASSWORD_LENGTH}
                      className="input w-48"
                      autoComplete="new-password"
                    />
                    <SubmitButton className="btn-secondary">Kaydet</SubmitButton>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Rol yetkileri</h2>
        <p className="text-sm text-muted-foreground">
          Her rolün yapabileceklerini buradan değiştirebilirsiniz. Yeni kişi eklendiğinde yalnızca rolünü seçmek yeterlidir.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {roles.map((r) => {
            const set = new Set(r.permissions.map((p) => p.permission));
            return (
              <form key={r.id} action={updateRolePermissionsAction.bind(null, r.id)} className="rounded-md border border-border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-medium">{r.name}</h3>
                  <span className="text-xs text-muted-foreground">{r._count.users} kullanıcı</span>
                </div>
                <div className="grid gap-1">
                  {ALL_PERMISSIONS.map((p) => (
                    <label key={p} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name={p}
                        defaultChecked={set.has(p)}
                        disabled={r.key === "yonetici" && p === "users.manage"}
                      />
                      {PERMISSIONS[p]}
                    </label>
                  ))}
                  {r.key === "yonetici" && <input type="hidden" name="users.manage" value="on" />}
                </div>
                <div className="mt-3">
                  <SubmitButton className="btn-secondary">Yetkileri kaydet</SubmitButton>
                </div>
              </form>
            );
          })}
        </div>
        <form action={createRoleAction} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="role-name">Yeni rol adı</label>
            <input id="role-name" name="name" className="input" placeholder="ör. NOC Ekibi" required minLength={2} />
          </div>
          <SubmitButton className="btn-secondary">Rol ekle</SubmitButton>
        </form>
      </section>
    </div>
  );
}

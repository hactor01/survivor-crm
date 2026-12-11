import Link from "next/link";
import { can, requireUser } from "@/lib/auth/current-user";
import { logout } from "../giris/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const nav: { href: string; label: string; show: boolean }[] = [
    { href: "/", label: "Özet", show: true },
    { href: "/musteriler", label: "Müşteriler", show: can(user, "customers.read.all") || can(user, "customers.read.own") },
    { href: "/teklifler", label: "Teklifler", show: can(user, "quotes.read.all") || can(user, "quotes.read.own") },
    { href: "/sozlesmeler", label: "Sözleşmeler", show: can(user, "contracts.read.all") || can(user, "contracts.read.own") || can(user, "contracts.hr") },
    { href: "/faturalar", label: "Faturalar", show: can(user, "invoices.create") || can(user, "invoices.send") },
    { href: "/urunler", label: "Ürünler", show: can(user, "products.read") },
    { href: "/ayarlar/parasut", label: "Paraşüt bağlantısı", show: can(user, "parasut.connect") || can(user, "parasut.sync") },
    { href: "/ayarlar/senkron-hatalari", label: "Senkron hataları", show: can(user, "sync_errors.manage") },
    { href: "/ayarlar/kvkk", label: "KVKK talepleri", show: can(user, "kvkk.manage") },
    { href: "/ayarlar/sozlesme-sablonlari", label: "Sözleşme şablonları", show: can(user, "contracts.templates") },
    { href: "/ayarlar/sirket", label: "Şirket bilgileri", show: can(user, "settings.manage") },
    { href: "/ayarlar/kullanicilar", label: "Kullanıcılar ve roller", show: can(user, "users.manage") },
    { href: "/ayarlar/kayitlar", label: "Değişiklik kayıtları", show: can(user, "audit.read") },
  ];
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-zinc-200 bg-white md:w-60 md:border-b-0 md:border-r">
        <div className="p-4">
          <Link href="/" className="text-lg font-semibold">Survivor CRM</Link>
          <p className="mt-1 text-xs text-zinc-500">{user.name} · {user.roleName}</p>
        </div>
        <nav className="flex flex-wrap gap-1 px-2 pb-3 md:flex-col">
          {nav.filter((n) => n.show).map((n) => (
            <Link key={n.href} href={n.href} className="rounded px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100">
              {n.label}
            </Link>
          ))}
          <form action={logout}>
            <button className="w-full rounded px-3 py-2 text-left text-sm text-zinc-500 hover:bg-zinc-100">Çıkış</button>
          </form>
        </nav>
      </aside>
      <main className="flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}

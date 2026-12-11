import { can, requireUser } from "@/lib/auth/current-user";
import { logout } from "../giris/actions";
import { SideNav, type NavEntry } from "./_nav/side-nav";

type Leaf = { href: string; label: string; show: boolean };
type Entry = Omit<NavEntry, "children"> & { show?: boolean; children?: Leaf[] };

/** Yetkiye göre görünür menü: boş grup gizlenir, tek alt öğeli grup doğrudan bağlantı olur. */
function build(entries: Entry[]): NavEntry[] {
  return entries.flatMap((e): NavEntry[] => {
    if (!e.children) return e.show === false ? [] : [{ key: e.key, label: e.label, icon: e.icon, href: e.href }];
    const kids = e.children.filter((c) => c.show).map(({ href, label }) => ({ href, label }));
    if (!kids.length) return [];
    return [{ key: e.key, label: e.label, icon: e.icon, children: kids }];
  });
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const main = build([
    { key: "ozet", label: "Güncel durum", icon: "dashboard", href: "/" },
    { key: "musteriler", label: "Müşteriler", icon: "users", href: "/musteriler", show: can(user, "customers.read.all") || can(user, "customers.read.own") },
    {
      key: "satislar",
      label: "Satışlar",
      icon: "trend",
      children: [
        { href: "/teklifler", label: "Teklifler", show: can(user, "quotes.read.all") || can(user, "quotes.read.own") },
        { href: "/sozlesmeler", label: "Sözleşmeler", show: can(user, "contracts.read.all") || can(user, "contracts.read.own") || can(user, "contracts.hr") },
        { href: "/faturalar", label: "Faturalar", show: can(user, "invoices.create") || can(user, "invoices.send") },
      ],
    },
    { key: "urunler", label: "Ürünler", icon: "box", href: "/urunler", show: can(user, "products.read") },
    {
      key: "parasut",
      label: "Paraşüt",
      icon: "link",
      children: [
        { href: "/ayarlar/parasut", label: "Bağlantı ve aktarım", show: can(user, "parasut.connect") || can(user, "parasut.sync") },
        { href: "/ayarlar/senkron-hatalari", label: "Senkron hataları", show: can(user, "sync_errors.manage") },
      ],
    },
  ]);
  const bottom = build([
    {
      key: "ayarlar",
      label: "Ayarlar",
      icon: "gear",
      children: [
        { href: "/ayarlar/sirket", label: "Şirket bilgileri", show: can(user, "settings.manage") },
        { href: "/ayarlar/sozlesme-sablonlari", label: "Sözleşme şablonları", show: can(user, "contracts.templates") },
        { href: "/ayarlar/kullanicilar", label: "Kullanıcılar ve roller", show: can(user, "users.manage") },
        { href: "/ayarlar/kvkk", label: "KVKK talepleri", show: can(user, "kvkk.manage") },
        { href: "/ayarlar/kayitlar", label: "Değişiklik kayıtları", show: can(user, "audit.read") },
      ],
    },
  ]);
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <SideNav main={main} bottom={bottom} userLine={`${user.name} · ${user.roleName}`} logout={logout} />
      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}

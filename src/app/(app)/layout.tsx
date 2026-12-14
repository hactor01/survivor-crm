import { can, requireUser } from "@/lib/auth/current-user";
import { logout } from "../giris/actions";
import { SideNav, type NavEntry } from "./_nav/side-nav";

type Leaf = { href: string; label: string; show: boolean; icon?: NavEntry["icon"]; soon?: boolean };
type Entry = Omit<NavEntry, "children"> & { show?: boolean; children?: Leaf[] };

/** Yetkiye göre görünür menü: boş grup gizlenir, tek alt öğeli grup doğrudan bağlantı olur. */
function build(entries: Entry[]): NavEntry[] {
  return entries.flatMap((e): NavEntry[] => {
    if (!e.children) return e.show === false ? [] : [{ key: e.key, label: e.label, icon: e.icon, href: e.href }];
    const kids = e.children.filter((c) => c.show).map(({ href, label, icon, soon }) => ({ href, label, icon, soon }));
    if (!kids.length) return [];
    return [{ key: e.key, label: e.label, icon: e.icon, children: kids }];
  });
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const finance = can(user, "customers.finance.read");
  const soon = (key: string, label: string, show = finance): Leaf => ({ href: `/yakinda/${key}`, label, icon: "chart", soon: true, show });
  const main = build([
    { key: "ozet", label: "Güncel durum", icon: "dashboard", href: "/" },
    {
      key: "satislar",
      label: "Satışlar",
      icon: "download",
      children: [
        { href: "/teklifler", label: "Teklifler", icon: "file", show: can(user, "quotes.read.all") || can(user, "quotes.read.own") },
        { href: "/faturalar", label: "Faturalar", icon: "invoice", show: can(user, "invoices.create") || can(user, "invoices.send") },
        { href: "/musteriler", label: "Müşteriler", icon: "building", show: can(user, "customers.read.all") || can(user, "customers.read.own") },
        { href: "/sozlesmeler", label: "Sözleşmeler", icon: "contract", show: can(user, "contracts.read.all") || can(user, "contracts.read.own") || can(user, "contracts.hr") },
        soon("satislar-raporu", "Satışlar Raporu", finance || can(user, "quotes.read.all")),
        soon("tahsilatlar-raporu", "Tahsilatlar Raporu"),
        soon("gelir-gider-raporu", "Gelir Gider Raporu"),
      ],
    },
    {
      key: "giderler",
      label: "Giderler",
      icon: "upload",
      children: [soon("gider-faturalari", "Gider Faturaları"), soon("tedarikciler", "Tedarikçiler"), soon("giderler-raporu", "Giderler Raporu")],
    },
    {
      key: "nakit",
      label: "Nakit",
      icon: "cash",
      children: [soon("kasa-banka", "Kasa ve Bankalar"), soon("tahsilatlar", "Tahsilatlar"), soon("odemeler", "Ödemeler")],
    },
    {
      key: "stok",
      label: "Stok",
      icon: "boxes",
      children: [
        { href: "/urunler", label: "Ürünler", icon: "box", show: can(user, "products.read") },
        soon("stok-durumu", "Stok Durumu", can(user, "products.read")),
        soon("depolar", "Depolar", can(user, "products.read")),
        soon("stok-hareketleri", "Stok Hareketleri", can(user, "products.read")),
      ],
    },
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
      <SideNav main={main} bottom={bottom} userName={user.name} userRole={user.roleName} logout={logout} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-7xl px-4 py-5 md:px-8 md:py-8">{children}</div>
      </main>
    </div>
  );
}

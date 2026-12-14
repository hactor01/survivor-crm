import Link from "next/link";
import { redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { Badge } from "@/components/badges";
import { Notice, PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { can, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { ProductSyncSummary } from "@/lib/parasut/products";
import { syncProductsAction } from "./actions";

const PAGE_SIZE = 50;

export default async function ProductsPage(props: PageProps<"/urunler">) {
  const user = await requireUser();
  if (!can(user, "products.read")) redirect("/?yetki=yok");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const archived = sp.arsiv === "1";
  const page = Math.max(1, Number(sp.sayfa) || 1);
  const showCost = can(user, "products.cost.read");

  const where: Prisma.ProductWhereInput = {
    ...(archived ? { OR: [{ archived: true }, { missingInParasut: true }] } : { archived: false, missingInParasut: false }),
    ...(q ? { AND: [{ OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] }] } : {}),
  };
  const [items, total, last] = await Promise.all([
    db.product.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.product.count({ where }),
    db.setting.findUnique({ where: { key: "parasut.lastProductSync" } }),
  ]);
  const summary = last?.value as ProductSyncSummary | undefined;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => `/urunler?${new URLSearchParams({ ...(q ? { q } : {}), ...(archived ? { arsiv: "1" } : {}), sayfa: String(p) })}`;

  return (
    <div>
      <PageHeader
        title="Ürünler ve hizmetler"
        description={`${total} kayıt · Ana kayıt Paraşüt'te; ürün eklemek veya değiştirmek için Paraşüt kullanılır.`}
        actions={
          can(user, "parasut.sync") ? (
            <form action={syncProductsAction}>
              <SubmitButton className="btn-secondary" pendingText="Kuyruğa alınıyor…">Paraşüt&apos;ten güncelle</SubmitButton>
            </form>
          ) : null
        }
      />
      {sp.senkron && <Notice tone="ok">Ürün güncellemesi kuyruğa alındı. Worker çalışıyorsa birkaç dakika içinde tamamlanır.</Notice>}
      {sp.hata === "baglanti" && <Notice tone="error">Önce Paraşüt bağlantısını kurun.</Notice>}
      <p className="mb-4 text-xs text-muted-foreground">
        {summary
          ? `Son güncelleme: ${formatDateTime(summary.finishedAt)} · ${summary.scanned} ürün tarandı, ${summary.created} yeni, ${summary.updated} değişen.`
          : "Ürünler henüz Paraşüt'ten alınmadı."}{" "}
        Otomatik güncelleme her gün 08:00, 13:00 ve 18:00&apos;de çalışır.
      </p>
      <form className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-sm" name="q" defaultValue={q} placeholder="Ürün adı veya kodu ara" />
        {archived && <input type="hidden" name="arsiv" value="1" />}
        <button className="btn-secondary">Ara</button>
        <Link href={archived ? "/urunler" : "/urunler?arsiv=1"} className="btn-secondary">
          {archived ? "Aktif ürünler" : "Arşivli ürünler"}
        </Link>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Kod</th>
              <th>Ad</th>
              <th>Birim</th>
              <th className="text-right">KDV</th>
              <th className="text-right">Satış fiyatı</th>
              {showCost && <th className="text-right">Alış fiyatı</th>}
              <th className="text-right">Stok</th>
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-xs">{p.code ?? "—"}</td>
                <td>
                  {p.name}{" "}
                  {p.archived && <Badge>Arşivli</Badge>}{" "}
                  {p.missingInParasut && <Badge tone="red">Paraşüt&apos;te bulunamadı</Badge>}
                </td>
                <td>{p.unit ?? "—"}</td>
                <td className="text-right">%{Number(p.vatRate)}</td>
                <td className="text-right whitespace-nowrap">{formatMoney(p.listPrice, p.currency)}</td>
                {showCost && <td className="text-right whitespace-nowrap">{formatMoney(p.buyingPrice, p.buyingCurrency ?? p.currency)}</td>}
                <td className="text-right">{p.inventoryTracking && p.stockCount != null ? Number(p.stockCount).toLocaleString("tr-TR") : "—"}</td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={showCost ? 7 : 6} className="text-muted-foreground">Kayıt yok.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center gap-2 text-sm">
          {page > 1 && <Link className="btn-secondary" href={href(page - 1)}>Önceki</Link>}
          <span>{page} / {pages}</span>
          {page < pages && <Link className="btn-secondary" href={href(page + 1)}>Sonraki</Link>}
        </div>
      )}
    </div>
  );
}

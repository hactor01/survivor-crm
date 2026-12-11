/** Menüde görünen ama henüz yapılmamış sayfalar: hangi adımda geleceği yazılır. */
export const COMING_SOON = {
  "satislar-raporu": { title: "Satışlar Raporu", step: 6, text: "Paraşüt'teki satış faturalarından aylık, müşteri ve ürün bazında satış raporu." },
  "tahsilatlar-raporu": { title: "Tahsilatlar Raporu", step: 6, text: "Paraşüt'teki tahsilatlardan dönem ve müşteri bazında tahsilat raporu, geciken alacaklar." },
  "gelir-gider-raporu": { title: "Gelir Gider Raporu", step: 6, text: "Satış ve gider faturalarından aylık gelir, gider ve kâr özeti." },
  "gider-faturalari": { title: "Gider Faturaları", step: 6, text: "Paraşüt'teki alış/gider faturalarının listesi (yalnızca okunur)." },
  tedarikciler: { title: "Tedarikçiler", step: 6, text: "Paraşüt'teki tedarikçi carileri ve bakiyeleri (yalnızca okunur)." },
  "giderler-raporu": { title: "Giderler Raporu", step: 6, text: "Kategori ve tedarikçi bazında gider raporu." },
  "kasa-banka": { title: "Kasa ve Bankalar", step: 6, text: "Paraşüt'teki kasa ve banka hesaplarının bakiyeleri (yalnızca okunur)." },
  tahsilatlar: { title: "Tahsilatlar", step: 6, text: "Müşterilerden yapılan tahsilatlar ve açık bakiyeler (Paraşüt'ten okunur)." },
  odemeler: { title: "Ödemeler", step: 6, text: "Tedarikçilere yapılan ödemeler (Paraşüt'ten okunur)." },
  "stok-durumu": { title: "Stok Durumu", step: 8, text: "Ürün bazında eldeki stok miktarları ve kritik stok uyarıları." },
  depolar: { title: "Depolar", step: 8, text: "Depo tanımları ve depo bazında stoklar." },
  "stok-hareketleri": { title: "Stok Hareketleri", step: 8, text: "Giriş, çıkış ve transfer hareketleri." },
} as const;
export type ComingSoonKey = keyof typeof COMING_SOON;

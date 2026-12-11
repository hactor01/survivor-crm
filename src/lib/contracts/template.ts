/** Sözleşme şablon değişkenleri. Şablonda {{musteri_unvan}} biçiminde yazılır. */
export const TEMPLATE_VARIABLES: Record<string, string> = {
  sozlesme_no: "Sözleşme numarası",
  sozlesme_baslik: "Sözleşme başlığı",
  baslangic_tarihi: "Başlangıç tarihi (GG.AA.YYYY)",
  bitis_tarihi: "Bitiş tarihi (GG.AA.YYYY)",
  tutar: "Dönem tutarı (KDV hariç)",
  odeme_donemi: "Ödeme dönemi (aylık, yıllık…)",
  bugun: "Bugünün tarihi",
  sirket_unvan: "Şirketimizin unvanı",
  sirket_adres: "Şirketimizin adresi",
  sirket_vergi_dairesi: "Şirketimizin vergi dairesi",
  sirket_vkn: "Şirketimizin VKN'si",
  musteri_unvan: "Müşteri unvanı",
  musteri_adres: "Müşteri adresi",
  musteri_vergi_dairesi: "Müşteri vergi dairesi",
  musteri_vkn: "Müşteri VKN/TCKN",
  musteri_yetkili: "Müşterinin birincil yetkilisi",
  musteri_eposta: "Müşteri e-posta",
  calisan_ad: "Çalışanın adı soyadı",
  calisan_eposta: "Çalışanın e-postası",
};

const VAR = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;

export function templateVariables(body: string): string[] {
  return [...new Set([...body.matchAll(VAR)].map((m) => m[1]))];
}

/** Değişkenleri doldurur. Bilinmeyen ya da boş değişkenler [eksik: ad] olarak kalır ve listelenir. */
export function renderTemplate(body: string, values: Record<string, string | null | undefined>) {
  const missing = new Set<string>();
  const text = body.replace(VAR, (_, key: string) => {
    const v = values[key];
    if (v === undefined || v === null || v === "") {
      missing.add(key);
      return `[eksik: ${key}]`;
    }
    return v;
  });
  return { text, missing: [...missing] };
}

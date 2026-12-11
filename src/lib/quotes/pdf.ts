import { join } from "node:path";
import PDFDocument from "pdfkit";
import type { CompanyInfo } from "@/lib/company";
import { calcTotals } from "./calc";

/** PDF için teklif görünümü: canlı tekliften ya da dondurulmuş revizyondan üretilir. */
export type QuotePdfData = {
  number: string;
  revision: number;
  title: string;
  issueDate: string; // YYYY-MM-DD
  validUntil: string | null;
  currency: string;
  exchangeRate: string | null;
  notes: string | null;
  customer: { title: string; taxNumber: string | null; taxOffice: string | null; address: string | null; district: string | null; city: string | null; email: string | null; phone: string | null };
  items: { description: string; quantity: string; unit: string | null; unitPrice: string; discountType: string | null; discountValue: string | null; vatRate: string; lineNet: string }[];
  ownerName?: string | null;
  ownerEmail?: string | null;
};

const FONT = join(process.cwd(), "assets/fonts/DejaVuSans.ttf");
const FONT_BOLD = join(process.cwd(), "assets/fonts/DejaVuSans-Bold.ttf");
const CUR: Record<string, string> = { TRL: "TRY", USD: "USD", EUR: "EUR", GBP: "GBP" };

const d = (s: string | null) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : "—");

export function renderQuotePdf(q: QuotePdfData, company: CompanyInfo): Promise<Buffer> {
  const money = (n: number | string) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: CUR[q.currency] ?? "TRY" }).format(Number(n));
  const totals = calcTotals(
    q.items.map((i) => ({
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      vatRate: Number(i.vatRate),
      discountType: (i.discountType as "PERCENT" | "AMOUNT" | null) ?? null,
      discountValue: i.discountValue != null ? Number(i.discountValue) : null,
    })),
  );

  const doc = new PDFDocument({ size: "A4", margins: { top: 40, bottom: 60, left: 40, right: 40 }, bufferPages: true, info: { Title: `${q.number} ${q.title}`, Author: company.name } });
  doc.registerFont("r", FONT);
  doc.registerFont("b", FONT_BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const L = 40;
  const W = doc.page.width - 80;
  const gray = "#52525b";

  // Başlık: şirket solda, teklif bilgileri sağda
  let y = 40;
  if (company.logo?.base64) {
    try {
      doc.image(Buffer.from(company.logo.base64, "base64"), L, y, { fit: [140, 50] });
      y += 56;
    } catch {
      /* logo okunamazsa atla */
    }
  }
  doc.font("b").fontSize(13).fillColor("black").text(company.name, L, y, { width: W / 2 });
  doc.font("r").fontSize(8).fillColor(gray);
  const compLines = [
    company.address,
    [company.taxOffice && `V.D.: ${company.taxOffice}`, company.taxNumber && `VKN: ${company.taxNumber}`].filter(Boolean).join("  "),
    [company.phone, company.email, company.web].filter(Boolean).join("  ·  "),
  ].filter(Boolean);
  doc.text(compLines.join("\n"), { width: W / 2 });
  const leftBottom = doc.y;

  doc.font("b").fontSize(18).fillColor("black").text("TEKLİF", L + W / 2, 40, { width: W / 2, align: "right" });
  doc.font("r").fontSize(9).fillColor(gray);
  doc.text(
    [
      `No: ${q.number}${q.revision > 1 ? `  (Revizyon ${q.revision})` : ""}`,
      `Tarih: ${d(q.issueDate)}`,
      `Geçerlilik: ${d(q.validUntil)}`,
      q.ownerName ? `Hazırlayan: ${q.ownerName}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    L + W / 2,
    66,
    { width: W / 2, align: "right" },
  );
  y = Math.max(leftBottom, doc.y) + 16;

  // Müşteri
  doc.moveTo(L, y).lineTo(L + W, y).strokeColor("#e4e4e7").stroke();
  y += 8;
  doc.font("b").fontSize(9).fillColor(gray).text("SAYIN", L, y);
  doc.font("b").fontSize(11).fillColor("black").text(q.customer.title, L, doc.y + 2, { width: W });
  doc.font("r").fontSize(8.5).fillColor(gray);
  const cust = [
    q.customer.address,
    [q.customer.district, q.customer.city].filter(Boolean).join(" / "),
    [q.customer.taxOffice && `V.D.: ${q.customer.taxOffice}`, q.customer.taxNumber && `VKN/TCKN: ${q.customer.taxNumber}`].filter(Boolean).join("  "),
    [q.customer.phone, q.customer.email].filter(Boolean).join("  ·  "),
  ].filter(Boolean);
  if (cust.length) doc.text(cust.join("\n"), { width: W });
  y = doc.y + 10;
  doc.font("b").fontSize(10).fillColor("black").text(q.title, L, y, { width: W });
  y = doc.y + 8;

  // Kalem tablosu
  const cols = [
    { k: "#", w: 22, a: "left" as const },
    { k: "Açıklama", w: W - 22 - 60 - 75 - 55 - 38 - 80, a: "left" as const },
    { k: "Miktar", w: 60, a: "right" as const },
    { k: "Birim fiyat", w: 75, a: "right" as const },
    { k: "İskonto", w: 55, a: "right" as const },
    { k: "KDV", w: 38, a: "right" as const },
    { k: "Tutar", w: 80, a: "right" as const },
  ];
  const header = () => {
    doc.rect(L, y, W, 18).fill("#f4f4f5");
    let x = L;
    doc.font("b").fontSize(8).fillColor("black");
    for (const c of cols) {
      doc.text(c.k, x + 3, y + 5, { width: c.w - 6, align: c.a });
      x += c.w;
    }
    y += 20;
  };
  header();
  doc.font("r").fontSize(8.5);
  q.items.forEach((it, idx) => {
    const disc = it.discountType === "PERCENT" ? `%${Number(it.discountValue)}` : it.discountType === "AMOUNT" ? money(it.discountValue ?? 0) : "";
    const cells = [
      String(idx + 1),
      it.description,
      `${Number(it.quantity).toLocaleString("tr-TR")} ${it.unit ?? ""}`.trim(),
      money(it.unitPrice),
      disc,
      `%${Number(it.vatRate)}`,
      money(it.lineNet),
    ];
    const h = Math.max(...cells.map((c, i) => doc.font("r").fontSize(8.5).heightOfString(c, { width: cols[i].w - 6 }))) + 6;
    if (y + h > doc.page.height - 80) {
      doc.addPage();
      y = 40;
      header();
    }
    let x = L;
    doc.font("r").fontSize(8.5).fillColor("black");
    cells.forEach((c, i) => {
      doc.text(c, x + 3, y + 3, { width: cols[i].w - 6, align: cols[i].a });
      x += cols[i].w;
    });
    y += h;
    doc.moveTo(L, y).lineTo(L + W, y).strokeColor("#e4e4e7").stroke();
  });

  // Toplamlar
  const rows: [string, string, boolean?][] = [["Ara toplam", money(totals.grossTotal)]];
  if (totals.discountTotal > 0) rows.push(["İskonto", `−${money(totals.discountTotal)}`]);
  for (const b of totals.vatBreakdown) rows.push([`KDV %${b.rate}`, money(b.vat)]);
  rows.push(["GENEL TOPLAM", money(totals.grandTotal), true]);
  if (q.currency !== "TRL" && q.exchangeRate) {
    rows.push([`Kur (1 ${q.currency})`, Number(q.exchangeRate).toLocaleString("tr-TR", { maximumFractionDigits: 4 })]);
    rows.push(["TL karşılığı", new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(totals.grandTotal * Number(q.exchangeRate))]);
  }
  if (y + rows.length * 15 + 20 > doc.page.height - 80) {
    doc.addPage();
    y = 40;
  }
  y += 8;
  for (const [k, v, strong] of rows) {
    doc.font(strong ? "b" : "r").fontSize(strong ? 10 : 9).fillColor("black");
    doc.text(k, L + W - 260, y, { width: 150, align: "right" });
    doc.text(v, L + W - 105, y, { width: 105, align: "right" });
    y += strong ? 17 : 14;
  }

  // Notlar
  if (q.notes) {
    y += 10;
    if (y > doc.page.height - 120) {
      doc.addPage();
      y = 40;
    }
    doc.font("b").fontSize(9).text("Açıklamalar ve koşullar", L, y);
    doc.font("r").fontSize(8.5).fillColor(gray).text(q.notes, L, doc.y + 3, { width: W });
    y = doc.y;
  }
  if (company.iban) {
    doc.moveDown(1);
    doc.font("b").fontSize(8.5).fillColor("black").text("Banka bilgileri", L, doc.y, { width: W });
    doc.font("r").fillColor(gray).text(`${company.bankName ? `${company.bankName} · ` : ""}IBAN: ${company.iban}`, { width: W });
  }

  // Alt bilgi ve sayfa numarası
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const fy = doc.page.height - 45;
    doc.font("r").fontSize(7).fillColor(gray);
    if (company.quoteFooter) doc.text(company.quoteFooter, L, fy, { width: W - 60, lineBreak: true, height: 30 });
    doc.text(`${q.number} · Sayfa ${i + 1}/${range.count}`, L + W - 120, fy, { width: 120, align: "right" });
  }
  doc.end();
  return done;
}

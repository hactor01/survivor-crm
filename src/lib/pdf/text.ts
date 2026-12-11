import { join } from "node:path";
import PDFDocument from "pdfkit";
import type { CompanyInfo } from "@/lib/company";

const FONT = join(process.cwd(), "assets/fonts/DejaVuSans.ttf");
const FONT_BOLD = join(process.cwd(), "assets/fonts/DejaVuSans-Bold.ttf");

/** Metin ağırlıklı belgeler (sözleşme) için PDF. Satır başında "# " ile başlayan satırlar başlık olur. */
export function renderTextPdf(
  doc0: { heading: string; meta: string[]; title: string; body: string; footerRef: string; draft?: boolean },
  company: CompanyInfo,
): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margins: { top: 50, bottom: 60, left: 55, right: 55 }, bufferPages: true, info: { Title: doc0.title, Author: company.name } });
  doc.registerFont("r", FONT);
  doc.registerFont("b", FONT_BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const L = 55;
  const W = doc.page.width - 110;
  const gray = "#52525b";

  let y = 50;
  if (company.logo?.base64) {
    try {
      doc.image(Buffer.from(company.logo.base64, "base64"), L, y, { fit: [120, 40] });
      y += 46;
    } catch {
      /* logo okunamazsa atla */
    }
  }
  doc.font("b").fontSize(11).fillColor("black").text(company.name, L, y, { width: W / 2 });
  doc.font("b").fontSize(13).text(doc0.heading, L + W / 2, 50, { width: W / 2, align: "right" });
  doc.font("r").fontSize(8.5).fillColor(gray).text(doc0.meta.join("\n"), L + W / 2, doc.y + 2, { width: W / 2, align: "right" });
  y = Math.max(doc.y, y + 20) + 18;
  doc.font("b").fontSize(12).fillColor("black").text(doc0.title, L, y, { width: W, align: "center" });
  doc.moveDown(1);

  for (const line of doc0.body.replace(/\r\n/g, "\n").split("\n")) {
    if (/^#{1,3}\s+/.test(line)) {
      doc.moveDown(0.4);
      doc.font("b").fontSize(10).fillColor("black").text(line.replace(/^#{1,3}\s+/, ""), L, doc.y, { width: W });
      doc.moveDown(0.2);
    } else if (line.trim() === "") {
      doc.moveDown(0.5);
    } else {
      doc.font("r").fontSize(9.5).fillColor("black").text(line, L, doc.y, { width: W, align: "justify" });
    }
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (doc0.draft) {
      doc.save().rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] });
      doc.font("b").fontSize(90).fillColor("#e4e4e7").opacity(0.5).text("TASLAK", 0, doc.page.height / 2 - 50, { width: doc.page.width, align: "center", lineBreak: false });
      doc.restore().opacity(1);
    }
    doc.font("r").fontSize(7).fillColor(gray);
    doc.text(`${doc0.footerRef} · Sayfa ${i + 1}/${range.count}`, L, doc.page.height - 40, { width: W, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}

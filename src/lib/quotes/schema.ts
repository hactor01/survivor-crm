import { z } from "zod";

export const CURRENCIES = ["TRL", "USD", "EUR", "GBP"] as const;
export const VAT_RATES = [0, 1, 10, 20] as const;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih GG.AA.YYYY biçiminde olmalı");
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();
const num = (msg: string) => z.coerce.number({ error: msg }).refine(Number.isFinite, msg);

export const quoteItemInput = z
  .object({
    productId: optText(64),
    description: z.string().trim().min(1, "Kalem açıklaması boş olamaz").max(1000),
    quantity: num("Miktar geçersiz").refine((v) => v > 0, "Miktar 0'dan büyük olmalı"),
    unit: optText(30),
    unitPrice: num("Birim fiyat geçersiz").refine((v) => v >= 0, "Birim fiyat negatif olamaz"),
    discountType: z.enum(["PERCENT", "AMOUNT"]).nullable().optional(),
    discountValue: z.coerce.number().min(0).nullable().optional(),
    vatRate: num("KDV oranı geçersiz").refine((v) => v >= 0 && v <= 100, "KDV oranı 0–100 arası olmalı"),
  })
  .refine((i) => !(i.discountType === "PERCENT" && (i.discountValue ?? 0) > 100), {
    message: "Yüzde iskonto 100'ü geçemez",
    path: ["discountValue"],
  });

export const quoteInput = z
  .object({
    customerId: z.string().min(1, "Müşteri seçin"),
    title: z.string().trim().min(2, "Teklif başlığı girin").max(250),
    issueDate: dateStr,
    validUntil: dateStr.nullable().optional(),
    currency: z.enum(CURRENCIES),
    exchangeRate: z.coerce.number().positive("Kur 0'dan büyük olmalı").nullable().optional(),
    exchangeRateSource: z.enum(["parasut", "manual"]).nullable().optional(),
    notes: optText(5000),
    internalNotes: optText(5000),
    ownerId: optText(64),
    items: z.array(quoteItemInput).min(1, "En az bir kalem ekleyin").max(200),
  })
  .superRefine((v, ctx) => {
    if (v.currency !== "TRL" && !v.exchangeRate) {
      ctx.addIssue({ code: "custom", path: ["exchangeRate"], message: "Dövizli teklif için kur girin" });
    }
    if (v.validUntil && v.validUntil < v.issueDate) {
      ctx.addIssue({ code: "custom", path: ["validUntil"], message: "Geçerlilik tarihi teklif tarihinden önce olamaz" });
    }
  })
  .transform((v) => ({ ...v, exchangeRate: v.currency === "TRL" ? null : v.exchangeRate ?? null }));

export type QuoteInput = z.infer<typeof quoteInput>;
export type QuoteItemInput = z.infer<typeof quoteItemInput>;

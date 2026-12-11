import { z } from "zod";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih geçersiz");
const opt = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === "" ? null : v)).nullable().optional();
const optDate = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .pipe(dateStr.nullable())
  .nullable()
  .optional();

export const contractInput = z
  .object({
    typeId: z.string().min(1, "Sözleşme türü seçin"),
    templateId: opt(64),
    counterparty: z.enum(["CUSTOMER", "EMPLOYEE"]),
    customerId: opt(64),
    employeeId: opt(64),
    quoteId: opt(64),
    title: z.string().trim().min(2, "Başlık girin").max(250),
    startDate: optDate,
    endDate: optDate,
    autoRenew: z.coerce.boolean().default(false),
    noticeDays: z.coerce.number().int().min(0).max(365).default(30),
    amount: z
      .string()
      .transform((v) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "").replace(",", "."))))
      .pipe(z.number().nonnegative("Tutar geçersiz").nullable())
      .nullable()
      .optional(),
    currency: z.enum(["TRL", "USD", "EUR", "GBP"]).default("TRL"),
    vatRate: z.coerce.number().min(0).max(100).default(20),
    billingPeriod: z.enum(["NONE", "ONE_TIME", "MONTHLY", "QUARTERLY", "YEARLY"]).default("NONE"),
    ownerId: opt(64),
  })
  .superRefine((v, ctx) => {
    if (v.counterparty === "CUSTOMER" && !v.customerId) ctx.addIssue({ code: "custom", path: ["customerId"], message: "Müşteri seçin" });
    if (v.counterparty === "EMPLOYEE" && !v.employeeId) ctx.addIssue({ code: "custom", path: ["employeeId"], message: "Çalışan seçin" });
    if (v.startDate && v.endDate && v.endDate < v.startDate)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "Bitiş tarihi başlangıçtan önce olamaz" });
    if (v.billingPeriod !== "NONE" && (!v.amount || !v.startDate))
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Ödeme planı için tutar ve başlangıç tarihi gerekli" });
  })
  .transform((v) => ({
    ...v,
    customerId: v.counterparty === "CUSTOMER" ? v.customerId ?? null : null,
    employeeId: v.counterparty === "EMPLOYEE" ? v.employeeId ?? null : null,
  }));

export type ContractInput = z.infer<typeof contractInput>;

export const templateInput = z.object({
  typeId: z.string().min(1, "Tür seçin"),
  name: z.string().trim().min(2, "Ad girin").max(200),
  body: z.string().trim().min(10, "Şablon metni çok kısa").max(200_000),
});

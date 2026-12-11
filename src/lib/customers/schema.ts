import { z } from "zod";
import { normalizeTaxNumber } from "@/lib/validation";

const optional = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const customerInput = z
  .object({
    type: z.enum(["COMPANY", "PERSON"]),
    title: z.string().trim().min(2, "Unvan en az 2 karakter olmalı").max(250),
    shortName: optional,
    taxNumber: optional,
    taxOffice: optional,
    address: optional,
    city: optional,
    district: optional,
    postalCode: optional,
    country: optional,
    isAbroad: z.boolean().default(false),
    email: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional()
      .refine((v) => !v || z.email().safeParse(v).success, "Geçerli bir e-posta girin"),
    phone: optional,
    notes: z
      .string()
      .trim()
      .max(5000)
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    ownerId: optional,
    kvkkConsent: z.boolean().default(false),
    kvkkConsentText: optional,
  })
  .superRefine((v, ctx) => {
    if (v.taxNumber && !v.isAbroad) {
      const n = normalizeTaxNumber(v.taxNumber);
      if (!n) {
        ctx.addIssue({
          code: "custom",
          path: ["taxNumber"],
          message: "Geçerli bir VKN (10 hane) veya TCKN (11 hane) girin",
        });
      } else if (v.type === "COMPANY" && n.length !== 10) {
        ctx.addIssue({ code: "custom", path: ["taxNumber"], message: "Firma için 10 haneli VKN girin" });
      }
    }
  })
  .transform((v) => ({
    ...v,
    taxNumber: v.taxNumber ? (v.isAbroad ? v.taxNumber : normalizeTaxNumber(v.taxNumber)) : null,
  }));

export type CustomerInput = z.infer<typeof customerInput>;

export const contactPersonInput = z.object({
  name: z.string().trim().min(2, "Ad soyad girin").max(200),
  title: optional,
  email: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .refine((v) => !v || z.email().safeParse(v).success, "Geçerli bir e-posta girin"),
  phone: optional,
  notes: optional,
  isPrimary: z.boolean().default(false),
});

export type ContactPersonInput = z.infer<typeof contactPersonInput>;

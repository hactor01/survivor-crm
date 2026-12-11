import { z } from "zod";
import { db } from "./db";

export const companyInput = z.object({
  name: z.string().trim().min(2, "Şirket unvanı girin").max(250),
  address: z.string().trim().max(500).default(""),
  taxOffice: z.string().trim().max(100).default(""),
  taxNumber: z.string().trim().max(20).default(""),
  phone: z.string().trim().max(50).default(""),
  email: z.string().trim().max(200).default(""),
  web: z.string().trim().max(200).default(""),
  bankName: z.string().trim().max(200).default(""),
  iban: z.string().trim().max(50).default(""),
  quoteFooter: z.string().trim().max(2000).default(""),
  quoteDefaultNotes: z.string().trim().max(5000).default(""),
});

export type CompanyInfo = z.infer<typeof companyInput> & { logo?: { mime: string; base64: string } | null };

export const DEFAULT_COMPANY: CompanyInfo = {
  name: "Survivor Bilişim",
  address: "",
  taxOffice: "",
  taxNumber: "",
  phone: "",
  email: "",
  web: "survivorbilisim.com",
  bankName: "",
  iban: "",
  quoteFooter: "",
  quoteDefaultNotes: "",
  logo: null,
};

export async function getCompany(): Promise<CompanyInfo> {
  const s = await db.setting.findUnique({ where: { key: "company" } });
  return { ...DEFAULT_COMPANY, ...((s?.value as Partial<CompanyInfo> | undefined) ?? {}) };
}

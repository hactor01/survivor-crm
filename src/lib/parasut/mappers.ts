import type { Resource } from "./client";

/** Paraşüt contacts kaynağının CRM'in kullandığı alanları */
export type ContactAttributes = {
  name?: string | null;
  short_name?: string | null;
  contact_type?: "person" | "company" | null;
  account_type?: "customer" | "supplier" | null;
  tax_number?: string | null;
  tax_office?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  district?: string | null;
  postal_code?: string | null;
  country?: string | null;
  is_abroad?: boolean | null;
  archived?: boolean | null;
  balance?: string | number | null;
  trl_balance?: string | number | null;
  usd_balance?: string | number | null;
  eur_balance?: string | number | null;
};

export type ContactPersonAttributes = {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
};

export type CrmCustomerForSync = {
  type: "COMPANY" | "PERSON";
  title: string;
  shortName: string | null;
  taxNumber: string | null;
  taxOffice: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  district: string | null;
  postalCode: string | null;
  country: string | null;
  isAbroad: boolean;
  parasutContactId: string | null;
};

export type CrmContactPersonForSync = {
  name: string;
  email: string | null;
  phone: string | null;
  title: string | null;
  notes: string | null;
  parasutContactPersonId: string | null;
};

const blank = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** CRM müşterisi → Paraşüt contacts gövdesi (POST/PUT). */
export function customerToContactPayload(c: CrmCustomerForSync, persons: CrmContactPersonForSync[]) {
  return {
    data: {
      ...(c.parasutContactId ? { id: c.parasutContactId } : {}),
      type: "contacts",
      attributes: {
        name: c.title.trim(),
        short_name: blank(c.shortName),
        contact_type: c.type === "COMPANY" ? "company" : "person",
        account_type: "customer",
        tax_number: blank(c.taxNumber),
        tax_office: blank(c.taxOffice),
        email: blank(c.email),
        phone: blank(c.phone),
        address: blank(c.address),
        city: blank(c.city),
        district: blank(c.district),
        postal_code: blank(c.postalCode),
        country: blank(c.country),
        is_abroad: c.isAbroad,
      } satisfies ContactAttributes,
      relationships: {
        contact_people: {
          data: persons.map((p) => ({
            ...(p.parasutContactPersonId ? { id: p.parasutContactPersonId } : {}),
            type: "contact_people",
            attributes: {
              name: p.name.trim(),
              email: blank(p.email),
              phone: blank(p.phone),
              notes: blank([p.title, p.notes].filter(Boolean).join(" - ")),
            } satisfies ContactPersonAttributes,
          })),
        },
      },
    },
  };
}

const num = (v: unknown): string | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : null;
};

/** Paraşüt cari bakiyeleri → CRM alanları (salt okunur). */
export function balancesFromContact(a: ContactAttributes) {
  return {
    balanceTrl: num(a.trl_balance ?? a.balance),
    balanceUsd: num(a.usd_balance),
    balanceEur: num(a.eur_balance),
    balanceFetchedAt: new Date(),
  };
}

/** İçe aktarım: Paraşüt carisi → yeni CRM müşterisi alanları. */
export function contactToCustomerData(r: Resource<ContactAttributes>) {
  const a = r.attributes;
  const tax = a.tax_number ? a.tax_number.replace(/[\s-]/g, "") : null;
  return {
    type: a.contact_type === "person" ? ("PERSON" as const) : ("COMPANY" as const),
    title: (a.name ?? "").trim() || `Paraşüt carisi #${r.id}`,
    shortName: blank(a.short_name),
    taxNumber: tax || null,
    taxOffice: blank(a.tax_office),
    email: blank(a.email),
    phone: blank(a.phone),
    address: blank(a.address),
    city: blank(a.city),
    district: blank(a.district),
    postalCode: blank(a.postal_code),
    country: blank(a.country),
    isAbroad: Boolean(a.is_abroad),
    parasutContactId: r.id,
  };
}

/** Yanıttaki included içinden carinin yetkili kişilerini çıkarır. */
export function contactPeopleFrom(r: Resource, included: Resource[]): Resource<ContactPersonAttributes>[] {
  const rel = r.relationships?.contact_people?.data;
  const ids = new Set((Array.isArray(rel) ? rel : []).map((x) => x.id));
  return included.filter((i) => i.type === "contact_people" && ids.has(i.id)) as Resource<ContactPersonAttributes>[];
}

/** CRM yetkili kişilerini Paraşüt'ten dönen kişilerle ad + e-posta üzerinden eşler. */
export function matchContactPeople(
  crm: { id: string; name: string; email: string | null; parasutContactPersonId: string | null }[],
  remote: Resource<ContactPersonAttributes>[],
): Map<string, string> {
  const key = (n?: string | null, e?: string | null) =>
    `${(n ?? "").trim().toLocaleLowerCase("tr")}|${(e ?? "").trim().toLocaleLowerCase("tr")}`;
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const p of crm) {
    if (p.parasutContactPersonId) {
      used.add(p.parasutContactPersonId);
      continue;
    }
  }
  for (const p of crm) {
    if (p.parasutContactPersonId) continue;
    const hit = remote.find((r) => !used.has(r.id) && key(r.attributes.name, r.attributes.email) === key(p.name, p.email));
    if (hit) {
      out.set(p.id, hit.id);
      used.add(hit.id);
    }
  }
  return out;
}

import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { recordSyncError, resolveSyncErrors } from "@/lib/sync-errors";
import { paginate, parasut, type Document, type ParasutClient, type Resource } from "./client";
import { ParasutError } from "./errors";
import {
  balancesFromContact,
  contactPeopleFrom,
  contactToCustomerData,
  customerToContactPayload,
  matchContactPeople,
  type ContactAttributes,
} from "./mappers";

export const JOB_PUSH_CUSTOMER = "parasut.customer.push";
export const JOB_PULL_CUSTOMER = "parasut.customer.pull";
export const JOB_IMPORT_CONTACTS = "parasut.contacts.import";

function single<A>(doc: Document<A>): Resource<A> {
  return Array.isArray(doc.data) ? doc.data[0] : doc.data;
}

async function markError(customerId: string, jobType: string, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  await db.customer.update({
    where: { id: customerId },
    data: { syncStatus: "ERROR", lastSyncError: message.slice(0, 1000) },
  });
  await recordSyncError({ jobType, entityType: "customer", entityId: customerId, message });
}

/**
 * CRM müşterisini Paraşüt'e yazar: cari yoksa VKN ile arar, bulamazsa oluşturur; varsa günceller.
 * Hiçbir koşulda Paraşüt'te kayıt silmez.
 */
export async function pushCustomer(customerId: string, opts: { client?: ParasutClient; jobId?: string } = {}) {
  const client = opts.client ?? parasut;
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    include: { contactPersons: { orderBy: { createdAt: "asc" } } },
  });
  if (!customer) return { skipped: "Müşteri bulunamadı" };
  if (customer.anonymizedAt) return { skipped: "Anonimleştirilmiş müşteri Paraşüt'e gönderilmez" };

  try {
    let contactId = customer.parasutContactId;

    // Bağlı değilse önce VKN/TCKN ile Paraşüt'te ara: mükerrer cari açılmasın.
    if (!contactId && customer.taxNumber) {
      const found = await client.get<ContactAttributes>("contacts", {
        query: { "filter[tax_number]": customer.taxNumber, "filter[account_type]": "customer" },
        jobId: opts.jobId,
      });
      const list = Array.isArray(found.data) ? found.data : [found.data];
      if (list.length > 1) {
        throw new ParasutError(
          `Paraşüt'te ${customer.taxNumber} vergi numarasıyla ${list.length} cari var. Muhasebe hangisinin doğru olduğunu belirleyip CRM'de eşleştirmeli.`,
        );
      }
      if (list.length === 1) contactId = list[0].id;
    }

    const payload = customerToContactPayload({ ...customer, parasutContactId: contactId }, customer.contactPersons);
    const doc = contactId
      ? await client.put<ContactAttributes>(`contacts/${contactId}`, payload, {
          query: { include: "contact_people" },
          jobId: opts.jobId,
        })
      : await client.post<ContactAttributes>("contacts", payload, {
          query: { include: "contact_people" },
          jobId: opts.jobId,
        });

    const contact = single(doc);
    const people = contactPeopleFrom(contact, doc.included ?? []);
    const matches = matchContactPeople(customer.contactPersons, people);

    await db.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customer.id },
        data: {
          parasutContactId: contact.id,
          syncStatus: "SYNCED",
          lastSyncedAt: new Date(),
          lastSyncError: null,
          ...balancesFromContact(contact.attributes),
        },
      });
      for (const [personId, remoteId] of matches) {
        await tx.contactPerson.update({ where: { id: personId }, data: { parasutContactPersonId: remoteId } });
      }
      if (contact.id !== customer.parasutContactId) {
        await audit(tx, {
          userId: null,
          entity: "customer",
          entityId: customer.id,
          action: customer.parasutContactId ? "parasut.relink" : "parasut.link",
          changes: { parasutContactId: [customer.parasutContactId, contact.id] },
        });
      }
    });
    await resolveSyncErrors("customer", customer.id);
    return { parasutContactId: contact.id, created: !contactId };
  } catch (err) {
    await markError(customer.id, JOB_PUSH_CUSTOMER, err);
    throw err;
  }
}

/** Bağlı müşterinin Paraşüt bakiyesini ve durumunu okur (yazma yapmaz). */
export async function pullCustomer(customerId: string, opts: { client?: ParasutClient; jobId?: string } = {}) {
  const client = opts.client ?? parasut;
  const customer = await db.customer.findUnique({ where: { id: customerId } });
  if (!customer?.parasutContactId) return { skipped: "Müşteri Paraşüt'e bağlı değil" };
  try {
    const doc = await client.get<ContactAttributes>(`contacts/${customer.parasutContactId}`, { jobId: opts.jobId });
    const contact = single(doc);
    await db.customer.update({
      where: { id: customer.id },
      data: {
        ...balancesFromContact(contact.attributes),
        syncStatus: customer.syncStatus === "ERROR" ? "ERROR" : "SYNCED",
        lastSyncedAt: new Date(),
      },
    });
    return { ok: true };
  } catch (err) {
    await markError(customer.id, JOB_PULL_CUSTOMER, err);
    throw err;
  }
}

export type ImportSummary = {
  scanned: number;
  created: number;
  linked: number;
  updated: number;
  duplicates: number;
  finishedAt: string;
};

/**
 * İlk kurulum: Paraşüt'teki müşteri carilerini CRM'e aktarır.
 * - Zaten bağlı müşterinin yalnızca bakiyesi güncellenir (iletişim bilgisinin ana kaynağı CRM'dir).
 * - Aynı VKN'li CRM müşterisi varsa bağlanır, yenisi açılmaz.
 * - Paraşüt'te aynı VKN birden fazla caride varsa ikincisi aktarılmaz, Senkron Hataları'na düşer.
 */
export async function importContacts(opts: { client?: ParasutClient; jobId?: string } = {}): Promise<ImportSummary> {
  const client = opts.client ?? parasut;
  const summary: ImportSummary = { scanned: 0, created: 0, linked: 0, updated: 0, duplicates: 0, finishedAt: "" };
  const seenTax = new Map<string, string>();

  for await (const page of paginate<ContactAttributes>(
    client,
    "contacts",
    { "filter[account_type]": "customer", include: "contact_people", sort: "id" },
    opts.jobId,
  )) {
    for (const r of page.items) {
      summary.scanned++;
      if (r.attributes.archived) continue;
      const data = contactToCustomerData(r);
      const balances = balancesFromContact(r.attributes);

      const linked = await db.customer.findUnique({ where: { parasutContactId: r.id } });
      if (linked) {
        await db.customer.update({ where: { id: linked.id }, data: { ...balances, lastSyncedAt: new Date() } });
        summary.updated++;
        if (data.taxNumber) seenTax.set(data.taxNumber, r.id);
        continue;
      }

      if (data.taxNumber) {
        const prev = seenTax.get(data.taxNumber);
        const byTax = await db.customer.findUnique({ where: { taxNumber: data.taxNumber } });
        if (prev || (byTax && byTax.parasutContactId && byTax.parasutContactId !== r.id)) {
          summary.duplicates++;
          await recordSyncError({
            jobType: JOB_IMPORT_CONTACTS,
            entityType: "parasut_contact",
            entityId: r.id,
            message: `Paraşüt'te ${data.taxNumber} vergi numarası birden fazla caride var (cari #${r.id} ve #${prev ?? byTax?.parasutContactId}). Bu cari aktarılmadı; muhasebe kontrol etmeli.`,
            payload: { name: data.title },
          });
          continue;
        }
        seenTax.set(data.taxNumber, r.id);
        if (byTax) {
          await db.$transaction(async (tx) => {
            await tx.customer.update({
              where: { id: byTax.id },
              data: { parasutContactId: r.id, syncStatus: "SYNCED", lastSyncedAt: new Date(), lastSyncError: null, ...balances },
            });
            await audit(tx, {
              userId: null,
              entity: "customer",
              entityId: byTax.id,
              action: "parasut.link",
              changes: { parasutContactId: [null, r.id], via: "VKN eşleşmesi" } as Prisma.InputJsonValue,
            });
          });
          summary.linked++;
          continue;
        }
      }

      const people = contactPeopleFrom(r, page.included);
      await db.$transaction(async (tx) => {
        const created = await tx.customer.create({
          data: {
            ...data,
            ...balances,
            syncStatus: "SYNCED",
            lastSyncedAt: new Date(),
            contactPersons: {
              create: people.map((p, i) => ({
                name: (p.attributes.name ?? "").trim() || "İsimsiz yetkili",
                email: p.attributes.email ?? null,
                phone: p.attributes.phone ?? null,
                notes: p.attributes.notes ?? null,
                isPrimary: i === 0,
                parasutContactPersonId: p.id,
              })),
            },
          },
        });
        await audit(tx, {
          userId: null,
          entity: "customer",
          entityId: created.id,
          action: "parasut.import",
          changes: { parasutContactId: [null, r.id] },
        });
      });
      summary.created++;
    }
  }

  summary.finishedAt = new Date().toISOString();
  await db.setting.upsert({
    where: { key: "parasut.lastImport" },
    create: { key: "parasut.lastImport", value: summary },
    update: { value: summary },
  });
  return summary;
}

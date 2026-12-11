"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ForbiddenError, requireUser } from "@/lib/auth/current-user";
import { contactPersonInput, customerInput } from "@/lib/customers/schema";
import {
  addContactPerson,
  completeDeletionRequest,
  createCustomer,
  createDeletionRequest,
  DuplicateTaxNumberError,
  rejectDeletionRequest,
  removeContactPerson,
  requestSync,
  setArchived,
  updateContactPerson,
  updateCustomer,
} from "@/lib/customers/service";

export type FormState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; ok?: string };

function customerFromForm(fd: FormData) {
  const s = (k: string) => (fd.get(k) as string | null) ?? "";
  return {
    type: s("type") || "COMPANY",
    title: s("title"),
    shortName: s("shortName"),
    taxNumber: s("taxNumber"),
    taxOffice: s("taxOffice"),
    address: s("address"),
    city: s("city"),
    district: s("district"),
    postalCode: s("postalCode"),
    country: s("country"),
    isAbroad: fd.get("isAbroad") === "on",
    email: s("email"),
    phone: s("phone"),
    notes: s("notes"),
    ownerId: s("ownerId"),
    kvkkConsent: fd.get("kvkkConsent") === "on",
    kvkkConsentText: s("kvkkConsentText"),
  };
}

function handle(err: unknown): FormState {
  if (err instanceof DuplicateTaxNumberError) {
    return { fieldErrors: { taxNumber: [`${err.message} (/musteriler/${err.existingId})`] } };
  }
  if (err instanceof ForbiddenError) return { error: err.message };
  console.error(err);
  return { error: "Kaydedilemedi. Lütfen tekrar deneyin." };
}

export async function saveCustomer(id: string | null, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = customerInput.safeParse(customerFromForm(fd));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  let targetId: string;
  try {
    targetId = id ? (await updateCustomer(user, id, parsed.data)).id : (await createCustomer(user, parsed.data)).id;
  } catch (err) {
    return handle(err);
  }
  revalidatePath("/musteriler");
  redirect(`/musteriler/${targetId}`);
}

export async function saveContactPerson(customerId: string, personId: string | null, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = contactPersonInput.safeParse({
    name: fd.get("name") ?? "",
    title: fd.get("title") ?? "",
    email: fd.get("email") ?? "",
    phone: fd.get("phone") ?? "",
    notes: fd.get("notes") ?? "",
    isPrimary: fd.get("isPrimary") === "on",
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    if (personId) await updateContactPerson(user, personId, parsed.data);
    else await addContactPerson(user, customerId, parsed.data);
  } catch (err) {
    return handle(err);
  }
  revalidatePath(`/musteriler/${customerId}`);
  return { ok: "Kaydedildi." };
}

export async function deleteContactPersonAction(customerId: string, personId: string) {
  const user = await requireUser();
  await removeContactPerson(user, personId);
  revalidatePath(`/musteriler/${customerId}`);
}

export async function archiveAction(customerId: string, archived: boolean) {
  const user = await requireUser();
  await setArchived(user, customerId, archived);
  revalidatePath(`/musteriler/${customerId}`);
  revalidatePath("/musteriler");
}

export async function syncNowAction(customerId: string) {
  const user = await requireUser();
  const result = await requestSync(user, customerId);
  revalidatePath(`/musteriler/${customerId}`);
  redirect(`/musteriler/${customerId}?senkron=${result}`);
}

export async function deletionRequestAction(customerId: string, fd: FormData) {
  const user = await requireUser();
  const reason = String(fd.get("reason") ?? "").trim() || null;
  await createDeletionRequest(user, customerId, reason);
  revalidatePath(`/musteriler/${customerId}`);
  revalidatePath("/ayarlar/kvkk");
}

export async function completeDeletionAction(requestId: string) {
  const user = await requireUser();
  await completeDeletionRequest(user, requestId);
  revalidatePath("/ayarlar/kvkk");
}

export async function rejectDeletionAction(requestId: string) {
  const user = await requireUser();
  await rejectDeletionRequest(user, requestId);
  revalidatePath("/ayarlar/kvkk");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { ForbiddenError } from "@/lib/auth/current-user";
import { quoteInput } from "@/lib/quotes/schema";
import {
  createQuote,
  deleteQuote,
  fetchExchangeRate,
  markSent,
  newRevision,
  QuoteRuleError,
  setOutcome,
  setQuoteArchived,
  updateQuote,
} from "@/lib/quotes/service";

export type QuoteFormState = { error?: string; fieldErrors?: Record<string, string> };

export async function saveQuoteAction(id: string | null, _: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const user = await requireUser();
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "Form verisi okunamadı." };
  }
  const parsed = quoteInput.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz bilgi", fieldErrors };
  }
  let quoteId: string;
  try {
    quoteId = id ? (await updateQuote(user, id, parsed.data)).id : (await createQuote(user, parsed.data)).id;
  } catch (err) {
    if (err instanceof QuoteRuleError || err instanceof ForbiddenError) return { error: err.message };
    throw err;
  }
  revalidatePath("/teklifler");
  redirect(`/teklifler/${quoteId}`);
}

export async function exchangeRateAction(currency: string, date: string): Promise<{ rate?: number; error?: string }> {
  await requireUser();
  try {
    const rate = await fetchExchangeRate(currency, date);
    return rate ? { rate } : { error: "Bu tarih için kur bulunamadı. Kuru elle girin." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

async function run(id: string, fn: () => Promise<unknown>, msg?: string) {
  try {
    await fn();
  } catch (err) {
    if (err instanceof QuoteRuleError || err instanceof ForbiddenError) redirect(`/teklifler/${id}?hata=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath(`/teklifler/${id}`);
  if (msg) redirect(`/teklifler/${id}?bilgi=${msg}`);
}

export async function markSentAction(id: string) {
  const user = await requireUser();
  let pushed = false;
  await run(id, async () => {
    pushed = await markSent(user, id);
  });
  redirect(`/teklifler/${id}?bilgi=${pushed ? "gonderildi-parasut" : "gonderildi"}`);
}

export async function newRevisionAction(id: string) {
  const user = await requireUser();
  await run(id, () => newRevision(user, id));
  redirect(`/teklifler/${id}/duzenle`);
}

export async function outcomeAction(id: string, outcome: "ACCEPTED" | "REJECTED", fd: FormData) {
  const user = await requireUser();
  const note = String(fd.get("note") ?? "").trim() || null;
  await run(id, () => setOutcome(user, id, outcome, note));
}

export async function archiveQuoteAction(id: string, archived: boolean) {
  const user = await requireUser();
  await run(id, () => setQuoteArchived(user, id, archived));
}

export async function deleteQuoteAction(id: string, fd: FormData) {
  const user = await requireUser();
  await run(id, () => deleteQuote(user, id, fd.get("confirmed") === "yes"));
  revalidatePath("/teklifler");
  redirect("/teklifler?silindi=1");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { ForbiddenError, requireUser } from "@/lib/auth/current-user";
import { contractInput } from "@/lib/contracts/schema";
import {
  ContractRuleError,
  createContract,
  getContract,
  rerenderContract,
  setContractArchived,
  transitionContract,
  updateContract,
} from "@/lib/contracts/service";
import { db } from "@/lib/db";
import { storeFile, UploadError } from "@/lib/files";

export type ContractFormState = { error?: string; fieldErrors?: Record<string, string> };

function parse(fd: FormData) {
  const raw = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
  return contractInput.safeParse({ ...raw, autoRenew: fd.get("autoRenew") === "on" });
}

export async function saveContractAction(id: string | null, _: ContractFormState, fd: FormData): Promise<ContractFormState> {
  const user = await requireUser();
  const parsed = parse(fd);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz bilgi", fieldErrors };
  }
  let cid: string;
  try {
    cid = id
      ? (await updateContract(user, id, parsed.data, String(fd.get("body") ?? ""))).id
      : (await createContract(user, parsed.data)).id;
  } catch (err) {
    if (err instanceof ContractRuleError || err instanceof ForbiddenError) return { error: err.message };
    throw err;
  }
  revalidatePath("/sozlesmeler");
  redirect(`/sozlesmeler/${cid}`);
}

async function run(id: string, fn: () => Promise<unknown>, info?: string) {
  try {
    await fn();
  } catch (err) {
    if (err instanceof ContractRuleError || err instanceof ForbiddenError || err instanceof UploadError)
      redirect(`/sozlesmeler/${id}?hata=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath(`/sozlesmeler/${id}`);
  if (info) redirect(`/sozlesmeler/${id}?bilgi=${encodeURIComponent(info)}`);
}

export async function transitionAction(id: string, t: "SEND" | "BACK_TO_DRAFT" | "SIGN" | "TERMINATE" | "EXPIRE", fd: FormData) {
  const user = await requireUser();
  await run(id, () =>
    transitionContract(user, id, t, {
      date: String(fd.get("date") ?? "") || null,
      reason: String(fd.get("reason") ?? "").trim() || null,
    }),
  );
}

export async function rerenderAction(id: string) {
  const user = await requireUser();
  let missing: string[] = [];
  await run(id, async () => {
    missing = await rerenderContract(user, id);
  });
  redirect(`/sozlesmeler/${id}/duzenle?${missing.length ? `eksik=${encodeURIComponent(missing.join(","))}` : "yenilendi=1"}`);
}

export async function archiveContractAction(id: string, archived: boolean) {
  const user = await requireUser();
  await run(id, () => setContractArchived(user, id, archived));
}

export async function uploadContractFileAction(id: string, fd: FormData) {
  const user = await requireUser();
  await run(
    id,
    async () => {
      const c = await getContract(user, id);
      if (!c) throw new ContractRuleError("Sözleşme bulunamadı.");
      const file = fd.get("file");
      if (!(file instanceof File)) throw new UploadError("Dosya seçin.");
      const kind = fd.get("kind") === "signed" ? "signed" : "attachment";
      const f = await storeFile({ entityType: "contract", entityId: id, kind, file, userId: user.id });
      await audit(db, { userId: user.id, entity: "contract", entityId: id, action: "file.upload", changes: { name: f.name, kind, sha256: f.sha256 } });
    },
    "Dosya yüklendi.",
  );
}

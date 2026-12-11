import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { db } from "./db";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED = new Set(["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);

function root() {
  return resolve(/* turbopackIgnore: true */ process.env.FILE_STORAGE_DIR || "./storage");
}

export class UploadError extends Error {}

/** Dosyayı diske yazar, kaydını tutar. Dosya adı kullanıcıdan gelir ama yol olarak kullanılmaz. */
export async function storeFile(opts: { entityType: string; entityId: string; kind: string; file: File; userId: string }) {
  const { file } = opts;
  if (file.size === 0) throw new UploadError("Dosya boş.");
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("Dosya en fazla 15 MB olabilir.");
  if (!ALLOWED.has(file.type)) throw new UploadError("Yalnızca PDF, Word (docx), PNG veya JPG yüklenebilir.");
  const buf = Buffer.from(await file.arrayBuffer());
  const now = new Date();
  const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}`;
  const path = join(/* turbopackIgnore: true */ root(), key);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buf, { mode: 0o600 });
  return db.storedFile.create({
    data: {
      entityType: opts.entityType,
      entityId: opts.entityId,
      kind: opts.kind,
      name: file.name.replace(/[\\/\r\n"]/g, "_").slice(0, 200) || "dosya",
      mime: file.type,
      size: file.size,
      sha256: createHash("sha256").update(buf).digest("hex"),
      storageKey: key,
      uploadedById: opts.userId,
    },
  });
}

export async function readStoredFile(storageKey: string): Promise<Buffer> {
  const base = root();
  const path = resolve(/* turbopackIgnore: true */ base, storageKey);
  if (!path.startsWith(base + sep)) throw new Error("Geçersiz dosya yolu");
  return readFile(/* turbopackIgnore: true */ path);
}

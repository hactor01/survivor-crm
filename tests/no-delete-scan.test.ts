import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Kaynak kodda Paraşüt'e DELETE isteği atan bir yol olmadığını statik olarak doğrular. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (p.includes("generated")) return [];
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}

describe("Paraşüt silme taraması", () => {
  const src = files(join(__dirname, "..", "src"));

  it("ParasutClient'ta delete metodu yok", () => {
    const client = readFileSync(join(__dirname, "..", "src/lib/parasut/client.ts"), "utf8");
    expect(client).not.toMatch(/\bdelete\s*\(|\bdel\s*\(/);
  });

  it("parasut.* üzerinden silme çağrısı yok", () => {
    for (const f of src) {
      const code = readFileSync(f, "utf8");
      expect(code, f).not.toMatch(/parasut\.(delete|del|remove)\s*\(/);
      expect(code, f).not.toMatch(/method:\s*["']DELETE["']/);
    }
  });
});

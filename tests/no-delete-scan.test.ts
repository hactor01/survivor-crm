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

  it("ParasutClient'ta genel bir delete metodu yok; tek DELETE teklif silme içindir", () => {
    const client = readFileSync(join(__dirname, "..", "src/lib/parasut/client.ts"), "utf8");
    expect(client).not.toMatch(/\b(delete|del|remove)\s*\(/);
    const deletes = client.match(/"DELETE"/g) ?? [];
    // Method tipi, guard bayrağı ve destroySalesOffer içindeki tek çağrı
    expect(deletes.length).toBe(3);
    expect(client).toMatch(/request<[^>]+>\("DELETE", `sales_offers\/\$\{salesOfferId\}`/);
  });

  it("destroySalesOffer yalnızca teklif servisinden çağrılır", () => {
    const callers = src.filter((f) => /destroySalesOffer\s*\(/.test(readFileSync(f, "utf8")));
    expect(callers.map((f) => f.split("/src/")[1]).sort()).toEqual(["lib/parasut/client.ts", "lib/quotes/service.ts"]);
  });

  it("parasut.* üzerinden silme çağrısı yok", () => {
    for (const f of src) {
      const code = readFileSync(f, "utf8");
      expect(code, f).not.toMatch(/parasut\.(delete|del|remove)\s*\(/);
      expect(code, f).not.toMatch(/method:\s*["']DELETE["']/);
    }
  });
});

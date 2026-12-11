import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";
import { maskForLog } from "@/lib/parasut/mask";

describe("token şifreleme", () => {
  const key = randomBytes(32);
  it("şifrele / çöz", () => {
    const c = encrypt("gizli-token", key);
    expect(c).not.toContain("gizli");
    expect(decrypt(c, key)).toBe("gizli-token");
  });
  it("yanlış anahtar ile çözülemez", () => {
    expect(() => decrypt(encrypt("x", key), randomBytes(32))).toThrow();
  });
});

describe("kayıt maskeleme", () => {
  it("token ve kişisel verileri gizler", () => {
    const m = maskForLog({
      access_token: "abc",
      data: { attributes: { name: "Örnek A.Ş.", email: "ayse@ornek.test", tax_number: "1234567890" } },
    }) as { access_token: string; data: { attributes: Record<string, string> } };
    expect(m.access_token).toBe("***");
    expect(m.data.attributes.name).toBe("Örnek A.Ş.");
    expect(m.data.attributes.email).not.toContain("ayse@");
    expect(m.data.attributes.tax_number).toBe("12***90");
  });
  it("çok büyük gövdeyi kısaltır", () => {
    const m = maskForLog({ x: "a".repeat(50_000) }) as { truncated?: boolean };
    expect(m.truncated).toBe(true);
  });
});

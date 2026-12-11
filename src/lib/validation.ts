/** Vergi kimlik numarası (VKN, 10 hane) algoritma kontrolü. */
export function isValidVkn(vkn: string): boolean {
  if (!/^\d{10}$/.test(vkn)) return false;
  const d = vkn.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const tmp = (d[i] + 10 - (i + 1)) % 10;
    if (tmp === 9) {
      sum += 9;
    } else {
      sum += (tmp * 2 ** (10 - (i + 1))) % 9;
    }
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** T.C. kimlik numarası (TCKN, 11 hane) algoritma kontrolü. */
export function isValidTckn(tckn: string): boolean {
  if (!/^[1-9]\d{10}$/.test(tckn)) return false;
  const d = tckn.split("").map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  const d11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d10 === d[9] && d11 === d[10];
}

/** VKN veya TCKN; boşluk ve tireleri temizler. Geçersizse null. */
export function normalizeTaxNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.replace(/[\s-]/g, "");
  if (v.length === 10 && isValidVkn(v)) return v;
  if (v.length === 11 && isValidTckn(v)) return v;
  return null;
}

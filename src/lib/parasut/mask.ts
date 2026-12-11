/** Kayıtlara yazılmadan önce kişisel verileri ve gizli değerleri maskeler. */
const SECRET_KEYS = new Set(["access_token", "refresh_token", "id_token", "client_secret", "code", "code_verifier", "password"]);
const PERSONAL_KEYS = new Set([
  "email",
  "phone",
  "fax",
  "tax_number",
  "iban",
  "address",
  "billing_address",
  "billing_phone",
  "billing_fax",
  "shipment_addres",
]);
const MAX_LOG_CHARS = 20_000;

function maskValue(key: string, value: unknown): unknown {
  if (value === null || value === undefined || value === "") return value;
  if (SECRET_KEYS.has(key)) return "***";
  if (PERSONAL_KEYS.has(key)) {
    const s = String(value);
    return s.length <= 4 ? "***" : `${s.slice(0, 2)}***${s.slice(-2)}`;
  }
  return walk(value);
}

function walk(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) out[k] = maskValue(k, val);
    return out;
  }
  return v;
}

export function maskForLog(body: unknown): unknown {
  if (body === undefined) return undefined;
  const masked = walk(body);
  const json = JSON.stringify(masked);
  if (json && json.length > MAX_LOG_CHARS) {
    return { truncated: true, preview: json.slice(0, MAX_LOG_CHARS) };
  }
  return masked;
}

import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "ENCRYPTION_KEY 32 baytlık base64 olmalı"),
  PARASUT_CLIENT_ID: z.string().default(""),
  PARASUT_CLIENT_SECRET: z.string().default(""),
  PARASUT_REDIRECT_URI: z.string().default("http://localhost:3000/parasut/callback"),
  PARASUT_COMPANY_ID: z.string().default(""),
  PARASUT_API_BASE: z.string().url().default("https://api.parasut.com"),
  PARASUT_AUTH_BASE: z.string().url().default("https://id.parasut.com"),
  PARASUT_RATE_LIMIT_PER_10S: z.coerce.number().int().positive().default(10),
  PARASUT_WRITES_ENABLED: z
    .string()
    .default("false")
    .transform((v) => v.toLowerCase() === "true"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Ortam değişkenlerini ilk kullanımda doğrular (build sırasında değil). */
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

/** Testler için. */
export function resetEnvCache() {
  cached = undefined;
}

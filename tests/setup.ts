import { randomBytes } from "node:crypto";

// Testler gerçek .env'e ihtiyaç duymaz; Paraşüt'e yazma her zaman kapalıdır.
process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? "postgresql://invalid/none";
process.env.PARASUT_WRITES_ENABLED = "false";
process.env.PARASUT_COMPANY_ID ??= "1";

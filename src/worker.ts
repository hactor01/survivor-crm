/**
 * Arka plan işleri (Paraşüt senkronu). Web uygulamasından ayrı çalışır:
 *   npm run worker
 */
import "dotenv/config";
import { getBoss } from "@/lib/jobs/boss";
import { registerWorkers } from "@/lib/jobs/handlers";

async function main() {
  const boss = await getBoss("worker");
  await registerWorkers(boss);
  console.log("[worker] Paraşüt kuyruğu dinleniyor");

  const shutdown = async () => {
    console.log("[worker] kapanıyor");
    await boss.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

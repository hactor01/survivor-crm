import { ParasutError } from "@/lib/parasut/errors";
import { importContacts, pullCustomer, pushCustomer } from "@/lib/parasut/contacts";
import { getAccessToken, getConnection } from "@/lib/parasut/tokens";
import { recordSyncError } from "@/lib/sync-errors";
import type { PgBoss } from "pg-boss";
import { QUEUES } from "./boss";

/**
 * Yeniden denemenin anlamı olmayan hatalarda (yasaklı istek, 4xx doğrulama hatası) iş
 * başarısız sayılmaz; hata zaten Senkron Hataları ekranına yazılmıştır.
 */
function rethrowIfRetryable(err: unknown) {
  if (err instanceof ParasutError && !err.retryable) {
    console.warn("[job] yeniden denenmeyecek hata:", err.message);
    return;
  }
  throw err;
}

export async function registerWorkers(boss: PgBoss) {
  await boss.work<{ customerId: string }>(QUEUES.pushCustomer, async (jobs) => {
    for (const job of jobs) {
      try {
        await pushCustomer(job.data.customerId, { jobId: job.id });
      } catch (err) {
        rethrowIfRetryable(err);
      }
    }
  });

  await boss.work<{ customerId: string }>(QUEUES.pullCustomer, async (jobs) => {
    for (const job of jobs) {
      try {
        await pullCustomer(job.data.customerId, { jobId: job.id });
      } catch (err) {
        rethrowIfRetryable(err);
      }
    }
  });

  await boss.work(QUEUES.importContacts, async (jobs) => {
    for (const job of jobs) {
      try {
        const summary = await importContacts({ jobId: job.id });
        console.log("[import] tamamlandı", summary);
      } catch (err) {
        await recordSyncError({
          jobType: QUEUES.importContacts,
          entityType: "import",
          entityId: "contacts",
          message: err instanceof Error ? err.message : String(err),
        });
        rethrowIfRetryable(err);
      }
    }
  });

  // Refresh token 30 gün kullanılmazsa düşer: her gün bir kez yenileyerek canlı tut.
  await boss.work(QUEUES.tokenKeepalive, async () => {
    if (await getConnection()) await getAccessToken({ forceRefresh: true });
  });
  await boss.schedule(QUEUES.tokenKeepalive, "0 4 * * *", {}, { tz: "Europe/Istanbul" });
}

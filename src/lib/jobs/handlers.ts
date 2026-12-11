import { ParasutError } from "@/lib/parasut/errors";
import { importContacts, pullCustomer, pushCustomer } from "@/lib/parasut/contacts";
import { syncProducts } from "@/lib/parasut/products";
import { expireContracts } from "@/lib/contracts/expire";
import { createInvoice, sendInvoice, trackInvoice } from "@/lib/parasut/invoices";
import { pushOfferStatus, pushQuoteOffer } from "@/lib/parasut/offers";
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

  await boss.work<{ quoteId: string }>(QUEUES.pushOffer, async (jobs) => {
    for (const job of jobs) {
      try {
        await pushQuoteOffer(job.data.quoteId, { jobId: job.id });
      } catch (err) {
        rethrowIfRetryable(err);
      }
    }
  });

  await boss.work<{ quoteId: string }>(QUEUES.offerStatus, async (jobs) => {
    for (const job of jobs) {
      try {
        await pushOfferStatus(job.data.quoteId, { jobId: job.id });
      } catch (err) {
        rethrowIfRetryable(err);
      }
    }
  });

  await boss.work(QUEUES.syncProducts, async (jobs) => {
    for (const job of jobs) {
      if (!(await getConnection())) return; // bağlantı yoksa zamanlanmış iş sessizce geçer
      try {
        const summary = await syncProducts({ jobId: job.id });
        console.log("[products] tamamlandı", summary);
      } catch (err) {
        await recordSyncError({
          jobType: QUEUES.syncProducts,
          entityType: "import",
          entityId: "products",
          message: err instanceof Error ? err.message : String(err),
        });
        rethrowIfRetryable(err);
      }
    }
  });
  // Ürünler günde 3 kez (kota dostu); ekrandan elle de başlatılabilir.
  await boss.schedule(QUEUES.syncProducts, "0 8,13,18 * * *", {}, { tz: "Europe/Istanbul" });

  for (const [queue, fn] of [
    [QUEUES.createInvoice, createInvoice],
    [QUEUES.sendInvoice, sendInvoice],
  ] as const) {
    await boss.work<{ requestId: string }>(queue, async (jobs) => {
      for (const job of jobs) {
        try {
          await fn(job.data.requestId, { jobId: job.id });
        } catch (err) {
          rethrowIfRetryable(err);
        }
      }
    });
  }
  await boss.work<{ requestId: string }>(QUEUES.trackInvoice, async (jobs) => {
    for (const job of jobs) await trackInvoice(job.data.requestId, { jobId: job.id }); // sürüyorsa hata → yeniden dener
  });

  // Süresi dolan sözleşmeler (CRM içi, Paraşüt'e dokunmaz)
  await boss.work(QUEUES.expireContracts, async () => {
    const n = await expireContracts();
    if (n) console.log(`[contracts] ${n} sözleşmenin süresi doldu`);
  });
  await boss.schedule(QUEUES.expireContracts, "15 1 * * *", {}, { tz: "Europe/Istanbul" });

  // Refresh token 30 gün kullanılmazsa düşer: her gün bir kez yenileyerek canlı tut.
  await boss.work(QUEUES.tokenKeepalive, async () => {
    if (await getConnection()) await getAccessToken({ forceRefresh: true });
  });
  await boss.schedule(QUEUES.tokenKeepalive, "0 4 * * *", {}, { tz: "Europe/Istanbul" });
}

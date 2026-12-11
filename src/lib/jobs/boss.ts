import { PgBoss } from "pg-boss";

export const QUEUES = {
  pushCustomer: "parasut.customer.push",
  pullCustomer: "parasut.customer.pull",
  importContacts: "parasut.contacts.import",
  tokenKeepalive: "parasut.token.keepalive",
  syncProducts: "parasut.products.sync",
  pushOffer: "parasut.offer.push",
  offerStatus: "parasut.offer.status",
  expireContracts: "crm.contracts.expire",
  createInvoice: "parasut.invoice.create",
  sendInvoice: "parasut.invoice.send",
  trackInvoice: "parasut.invoice.track",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const RETRY = { retryLimit: 5, retryDelay: 30, retryBackoff: true, retryDelayMax: 900 };

const globalForBoss = globalThis as unknown as { boss?: Promise<PgBoss> };

async function create(role: "web" | "worker") {
  const boss = new PgBoss({
    connectionString: process.env.DATABASE_URL!,
    // Web süreci yalnızca iş ekler; bakım ve zamanlama worker'da çalışır.
    supervise: role === "worker",
    schedule: role === "worker",
  });
  boss.on("error", (err) => console.error("[pg-boss]", err));
  await boss.start();
  // Aynı müşteri için aynı anda tek iş: stately + singletonKey
  await boss.createQueue(QUEUES.pushCustomer, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.pullCustomer, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.importContacts, { policy: "stately", ...RETRY, retryLimit: 2 });
  await boss.createQueue(QUEUES.tokenKeepalive, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.pushOffer, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.offerStatus, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.createInvoice, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.sendInvoice, { policy: "stately", ...RETRY });
  // İzleme: 20 sn aralıkla ~30 dk boyunca
  await boss.createQueue(QUEUES.trackInvoice, { policy: "stately", retryLimit: 90, retryDelay: 20, retryBackoff: false });
  await boss.createQueue(QUEUES.expireContracts, { policy: "stately", ...RETRY });
  await boss.createQueue(QUEUES.syncProducts, { policy: "stately", ...RETRY, retryLimit: 2 });
  return boss;
}

export function getBoss(role: "web" | "worker" = "web"): Promise<PgBoss> {
  globalForBoss.boss ??= create(role).catch((e) => {
    globalForBoss.boss = undefined;
    throw e;
  });
  return globalForBoss.boss;
}

export async function enqueue(name: QueueName, data: Record<string, unknown> = {}, singletonKey?: string) {
  const boss = await getBoss();
  return boss.send(name, data, singletonKey ? { singletonKey } : undefined);
}

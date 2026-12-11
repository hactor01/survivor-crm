"use server";

import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { assertCan, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { enqueue, QUEUES } from "@/lib/jobs/boss";
import { getConnection } from "@/lib/parasut/tokens";

/** Paraşüt'ten ürünleri okur (Paraşüt'e hiçbir şey yazmaz). */
export async function syncProductsAction() {
  const user = await requireUser();
  assertCan(user, "parasut.sync");
  if (!(await getConnection())) redirect("/urunler?hata=baglanti");
  await enqueue(QUEUES.syncProducts, { requestedBy: user.id }, "products");
  await audit(db, { userId: user.id, entity: "parasut_connection", entityId: "1", action: "products.sync" });
  redirect("/urunler?senkron=1");
}

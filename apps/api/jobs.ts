import { Queue, Worker } from "bullmq";
import { db } from "./trade";
// At most one expiry notice for each branch/SKU/day per scheduler execution.
export async function checkExpiry() {
  const now = new Date();
  const soon = await db.stock.findMany({
    where: { expiry: { lte: new Date(+now + 72 * 3600000) }, qty: { gt: 0 } },
  });
  const today = new Date(now.toISOString().slice(0, 10));
  for (const p of soon) {
    const where = { branch: p.branch, kind: "Expiry", label: p.sku };
    if (
      !(await db.event.findFirst({
        where: { ...where, created: { gte: today } },
      }))
    )
      await db.event.create({
        data: { ...where, actor: "scheduler", amount: 0 },
      });
  }
}
export async function schedule() {
  if (!process.env.REDIS_HOST) return;
  const connection = { host: process.env.REDIS_HOST, port: 6379 };
  const q = new Queue("stock-watch", { connection });
  const worker = new Worker("stock-watch", checkExpiry, { connection });
  worker.on("failed", (_, err) => console.error(err.message));
  await q.upsertJobScheduler(
    "expiry",
    { every: 3600000 },
    { name: "expiry", opts: { removeOnComplete: 24, removeOnFail: 12 } },
  );
}

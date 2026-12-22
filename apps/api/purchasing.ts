import { z } from "zod";
import { User } from "@prisma/client";
import { allow, db, manage } from "./trade";
import { ConflictException } from "@nestjs/common";
export async function purchase(u: User, branch: number, b: unknown) {
  allow(manage(u));
  const data = z
    .union([
      z.object({ receive: z.int().positive() }),
      z.object({
        supplier: z.string().trim().min(2).max(80),
        sku: z.string().max(32),
        qty: z.int().min(1).max(10000),
      }),
    ])
    .parse(b);
  return db.$transaction(async (t) => {
    if ("receive" in data) {
      const found = await t.event.findFirstOrThrow({
        where: { id: data.receive, branch, kind: "Purchase" },
      });
      const { sku } = JSON.parse(found.label);
      const locked = await t.event.updateMany({
        where: { id: found.id, kind: "Purchase" },
        data: { kind: "Received" },
      });
      if (!locked.count) throw new ConflictException();
      await t.stock.update({
        where: { branch_sku: { branch, sku } },
        data: { qty: { increment: found.amount } },
      });
      return t.event.create({
        data: {
          actor: u.id,
          branch,
          kind: "Stock",
          label: sku,
          amount: found.amount,
        },
      });
    }
    const { sku, supplier, qty } = data;
    await t.stock.findUniqueOrThrow({ where: { branch_sku: { branch, sku } } });
    return t.event.create({
      data: {
        actor: u.id,
        branch,
        kind: "Purchase",
        label: JSON.stringify({ sku, supplier }),
        amount: qty,
      },
    });
  });
}
// Item-to-item co-purchase scores use only completed baskets from this store.
export async function recommend(branch: number, user: string) {
  const orders = await db.sale.findMany({
    where: { branch, status: { in: ["Paid", "Delivered"] } },
    select: { actor: true, lines: true },
  });
  const history = new Set<string>(),
    counts = new Map<string, number>();
  const baskets = orders.map((o) => {
    const skus = (o.lines as { sku: string }[]).map((l) => l.sku);
    if (o.actor === user) skus.forEach((k) => history.add(k));
    return skus;
  });
  for (const basket of baskets) {
    const score = basket.some((k) => history.has(k)) ? 5 : 1;
    for (const k of basket)
      if (!history.has(k)) counts.set(k, (counts.get(k) || 0) + score);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k]) => k);
}

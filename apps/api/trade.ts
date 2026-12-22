import { PrismaClient, User } from "@prisma/client";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { randomInt } from "node:crypto";
import { z } from "zod";
export const db = new PrismaClient();
export const line = z.object({
  sku: z.string().min(1).max(32),
  qty: z.int().min(1).max(100),
});
const basket = z.object({
  id: z.uuid(),
  items: z.array(line).min(1).max(50),
  payment: z.enum(["Cash", "UPI", "Card", "COD", "Cash + UPI"]),
  address: z.string().trim().max(180).default(""),
  discount: z.int().min(0).max(50).default(0),
  reserve: z.boolean().default(false),
  cash: z.int().nonnegative().default(0),
  expected: z.int().optional(),
  coupon: z.string().default(""),
});
export function amounts(
  lines: { qty: number; price: number; tax: number }[],
  percent: number,
) {
  let total = 0,
    tax = 0,
    discount = 0;
  for (const l of lines) {
    const gross = l.price * l.qty,
      off = Math.round((gross * percent) / 100);
    discount += off;
    total += gross - off;
    tax += Math.round(((gross - off) * l.tax) / (100 + l.tax));
  }
  return { total, tax, discount };
}
export function allow(ok: boolean) {
  if (!ok) throw new ForbiddenException();
}
export const staff = (u: User) =>
  ["admin", "owner", "manager", "cashier"].includes(u.role);
export const manage = (u: User) =>
  ["admin", "owner", "manager"].includes(u.role);
export async function checkout(u: User, branch: number, input: unknown) {
  const b = basket.parse(input),
    online = u.role === "customer";
  allow(online || staff(u));
  if (new Set(b.items.map((i) => i.sku)).size !== b.items.length)
    throw new BadRequestException("Combine duplicate products into one line");
  if (
    (online && (b.reserve || b.discount !== 0)) ||
    (!online && b.coupon !== "") ||
    online !== (b.payment === "COD") ||
    (online && b.address.length < 6) ||
    (b.coupon && b.coupon !== "LOCAL10")
  )
    throw new BadRequestException("Check payment, address or coupon");
  return db.$transaction(async (t) => {
    await t.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${b.id}))`;
    const existing = await t.sale.findUnique({ where: { id: b.id } });
    if (existing) {
      allow(existing.actor === u.id && existing.branch === branch);
      const saved = existing.lines as { sku: string; qty: number }[];
      if (
        existing.payment !== b.payment ||
        existing.cash !== b.cash ||
        saved.length !== b.items.length ||
        !saved.every((l) =>
          b.items.some((i) => l.sku === i.sku && l.qty === i.qty),
        )
      )
        throw new ConflictException("Sale ID belongs to a different basket");
      return { id: b.id };
    }
    const lines = [];
    for (const { sku, qty } of b.items.sort((a, b) =>
      a.sku.localeCompare(b.sku),
    )) {
      const changed = await t.stock.updateMany({
        where: {
          branch,
          sku,
          qty: { gte: qty },
          OR: [{ expiry: null }, { expiry: { gt: new Date() } }],
        },
        data: { qty: { decrement: qty } },
      });
      if (!changed.count)
        throw new ConflictException("Insufficient or expired stock for " + sku);
      const { name, price, tax, cost } = await t.stock.findUniqueOrThrow({
        where: { branch_sku: { branch, sku } },
      });
      lines.push({ sku, name, qty, price, tax, cost });
    }
    if (b.payment !== "Cash + UPI" && b.cash !== 0)
      throw new BadRequestException("Unexpected split tender");
    const totals = amounts(lines, online ? (b.coupon ? 10 : 0) : b.discount);
    if (b.expected !== undefined && b.expected !== totals.total)
      throw new ConflictException("Prices changed. Review your bill");
    if (b.payment === "Cash + UPI" && (b.cash <= 0 || b.cash >= totals.total))
      throw new BadRequestException("Enter the cash portion of the split");
    if (totals.total > 2_000_000_000)
      throw new BadRequestException("Split this bill");
    await t.sale.create({
      data: {
        id: b.id,
        branch,
        actor: u.id,
        lines,
        ...totals,
        status: online ? "Placed" : b.reserve ? "Reserved" : "Paid",
        cash: b.payment === "Cash + UPI" ? b.cash : 0,
        payment: b.payment,
        address: online ? b.address : "",
        otp: online ? String(randomInt(100000, 1000000)) : "",
      },
    });
    await t.event.create({
      data: {
        branch,
        actor: u.id,
        kind: !online && b.reserve ? "Reservation" : "Sale",
        label: b.id,
        amount: totals.total,
      },
    });
    return { id: b.id };
  });
}
export async function transition(u: User, branch: number, input: unknown) {
  const { id, status, otp } = z
    .object({
      id: z.string().max(60),
      status: z.enum([
        "Paid",
        "Packed",
        "On route",
        "Delivered",
        "Cancelled",
        "Refunded",
      ]),
      otp: z.string().optional(),
    })
    .parse(input);
  return db.$transaction(async (t) => {
    const s = await t.sale.findFirstOrThrow({ where: { id, branch } });
    if (
      status === "Paid" &&
      s.status === "Paid" &&
      s.actor === u.id &&
      staff(u)
    )
      return { id };
    const courier = u.role === "rider";
    allow(
      (s.status === "Reserved" &&
        s.actor === u.id &&
        staff(u) &&
        ["Cancelled", "Paid"].includes(status)) ||
        (staff(u) && s.status === "Placed" && status === "Packed") ||
        (courier && s.status === "Packed" && status === "On route") ||
        (courier &&
          s.rider === u.id &&
          s.status === "On route" &&
          status === "Delivered" &&
          s.otp === otp) ||
        ((staff(u) || s.actor === u.id) &&
          s.status === "Placed" &&
          status === "Cancelled") ||
        (manage(u) &&
          ["Paid", "Delivered"].includes(s.status) &&
          status === "Refunded"),
    );
    const count = await t.sale.updateMany({
      where: { id, status: s.status },
      data: {
        status,
        ...(["Delivered", "Cancelled"].includes(status)
          ? { location: "", otp: "" }
          : {}),
        ...(courier ? { rider: u.id } : {}),
      },
    });
    if (!count.count) throw new ConflictException();
    const reverse = ["Refunded", "Cancelled"].includes(status);
    if (reverse)
      for (const { sku, qty } of s.lines as any[])
        await t.stock.update({
          where: { branch_sku: { branch, sku } },
          data: { qty: { increment: qty } },
        });
    await t.event.create({
      data: {
        branch,
        actor: u.id,
        kind: status,
        label: id,
        amount: reverse ? -s.total : 0,
      },
    });
    return { id };
  });
}

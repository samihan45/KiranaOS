import { purchase, recommend } from "./purchasing";
import { schedule } from "./jobs";
import "reflect-metadata";
import {
  Module,
  Controller,
  Post,
  Get,
  Req,
  Body,
  UnauthorizedException,
  BadRequestException,
  UseFilters,
  Catch,
  ArgumentsHost,
  HttpException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Response, NextFunction, Request } from "express";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { hash, verify } from "argon2";
import { rateLimit } from "express-rate-limit";
import { randomBytes } from "crypto";
import { z } from "zod";
import { db, allow, staff, manage, checkout, transition } from "./trade";
if (process.env.DEMO !== "true" && (process.env.JWT_SECRET?.length ?? 0) < 32)
  throw Error("Set JWT_SECRET to at least 32 characters outside demo mode");
const secret = process.env.JWT_SECRET || randomBytes(48).toString("hex");
let io: Server;
const login = z.object({
  id: z.string().regex(/^[a-z0-9_-]{4,40}$/),
  password: z.string().min(8).max(120),
});
async function context(r: Request) {
  let id;
  try {
    const header = r.headers.authorization || "";
    if (!/^Bearer /i.test(header)) throw new UnauthorizedException();
    id = jwt.verify(header.slice(7), secret, { algorithms: ["HS256"] })
      .sub as string;
  } catch {
    throw new UnauthorizedException("Sign in again");
  }
  const u = await db.user.findUnique({ where: { id } });
  if (!u?.active) throw new UnauthorizedException();
  const stores = await db.store.findMany({
    where: ["admin", "customer"].includes(u.role)
      ? {}
      : u.role === "owner"
        ? { org: u.org }
        : { id: u.branch },
    orderBy: { id: "asc" },
  });
  if (
    r.query.branch !== undefined &&
    (typeof r.query.branch !== "string" || !/^[1-9]\d*$/.test(r.query.branch))
  )
    throw new BadRequestException("Invalid branch");
  const branch = Number(r.query.branch || stores[0]?.id);
  allow(stores.some((s) => s.id === branch));
  return { u, branch, stores };
}
@Catch()
class Errors {
  catch(e: any, h: ArgumentsHost) {
    const status =
      e instanceof HttpException
        ? e.getStatus()
        : e instanceof z.ZodError
          ? 400
          : e.code === "P2002"
            ? 409
            : e.code === "P2025"
              ? 404
              : 500;
    if (status === 500) console.error(e.message);
    h.switchToHttp()
      .getResponse()
      .status(status)
      .json({
        status,
        message:
          e instanceof HttpException
            ? e.message
            : status === 400
              ? "Check your input"
              : status === 409
                ? "Record exists"
                : status === 404
                  ? "Record unavailable"
                  : "Service unavailable",
      });
  }
}
@Controller("api")
@UseFilters(Errors)
class Api {
  @Get("health") async ping() {
    await db.$queryRaw`SELECT 1`;
    return { ready: true, demo: process.env.DEMO === "true" };
  }
  @Post("register") async register(@Body() body: unknown) {
    const { id, password } = login.parse(body);
    await db.user.create({
      data: {
        id,
        password: await hash(password),
        org: 0,
        branch: 0,
        role: "customer",
      },
    });
    return this.sign(body);
  }
  @Post("login") async sign(@Body() body: unknown) {
    const { id, password } = login.parse(body);
    const user = await db.user.findUnique({ where: { id } });
    if (!user?.active || !(await verify(user.password, password)))
      throw new UnauthorizedException("Invalid credentials");
    return { token: jwt.sign({ sub: id }, secret, { expiresIn: "8h" }) };
  }
  @Get("workspace") async home(@Req() r: Request) {
    const { u, branch, stores } = await context(r);
    const stock = await db.stock.findMany({
      where: { branch },
      orderBy: { id: "asc" },
    });
    const rider = u.role === "rider";
    const orders = await db.sale.findMany({
      where: {
        branch,
        ...(staff(u)
          ? {}
          : rider
            ? { OR: [{ status: "Packed" }, { rider: u.id }] }
            : { actor: u.id }),
      },
      orderBy: { created: "desc" },
    });
    const events = staff(u)
      ? await db.event.findMany({
          where: { branch },
          orderBy: { id: "desc" },
        })
      : [];
    const users =
      u.role === "admin"
        ? await db.user.findMany({
            select: { id: true, role: true, active: true },
          })
        : [];
    return {
      id: u.id,
      role: u.role,
      branch,
      stores,
      users,
      suggestions: u.role === "customer" ? await recommend(branch, u.id) : [],
      events,
      stock: stock.map((p) => ({ ...p, cost: manage(u) ? p.cost : undefined })),
      orders: orders
        .filter(
          (s, i) =>
            i < 100 ||
            ["Placed", "Reserved", "Packed", "On route"].includes(s.status),
        )
        .map((s) => ({
          ...s,
          actor: rider && !s.rider ? undefined : s.actor,
          feedback: rider ? "" : s.feedback,
          rating: rider ? 0 : s.rating,
          location: s.status === "On route" ? s.location : "",
          ticket: rider ? "" : s.ticket,
          reply: rider ? "" : s.reply,
          otp: s.actor === u.id && s.status === "On route" ? s.otp : undefined,
          address: rider && !s.rider ? "" : s.address,
          lines: (s.lines as any[]).map((l) => ({
            ...l,
            cost: manage(u) ? l.cost : undefined,
          })),
        })),
    };
  }
  @Post("service") async service(@Req() r: Request, @Body() b: unknown) {
    const { u, branch } = await context(r);
    const { id, location, rating, feedback, ticket, reply } = z
      .object({
        id: z.string().min(1).max(60),
        location: z
          .tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])
          .optional(),
        rating: z.int().min(1).max(5).optional(),
        feedback: z.string().max(200).optional(),
        ticket: z.string().trim().min(1).max(300).optional(),
        reply: z.string().trim().min(1).max(300).optional(),
      })
      .parse(b);
    if ([location, ticket, reply, rating].filter(Boolean).length !== 1)
      throw new BadRequestException("Send one service action");
    const s = await db.sale.findFirstOrThrow({ where: { id, branch } });
    if (location) {
      allow(s.status === "On route" && s.rider === u.id);
      await db.sale.updateMany({
        where: { id, status: "On route" },
        data: { location: location.join(",") },
      });
    } else if (reply) {
      allow(staff(u) && !!s.ticket);
      await db.sale.update({ where: { id }, data: { reply } });
    } else {
      allow(
        s.actor === u.id &&
          u.role === "customer" &&
          (!!ticket || (!!rating && s.status === "Delivered")),
      );
      await db.sale.update({
        where: { id },
        data: ticket ? { ticket, reply: "" } : { rating, feedback },
      });
    }
    return notify({ id });
  }
  @Post("sales") async sell(@Req() r: Request, @Body() body: unknown) {
    const { u, branch } = await context(r);
    return notify(await checkout(u, branch, body));
  }
  @Post("status") async step(@Req() r: Request, @Body() body: unknown) {
    const { u, branch } = await context(r);
    return notify(await transition(u, branch, body));
  }
  @Post("users") async toggle(@Req() r: Request, @Body() b: unknown) {
    const { u } = await context(r);
    allow(u.role === "admin");
    const { id, active } = z
      .object({ id: z.string(), active: z.boolean() })
      .parse(b);
    allow(id !== u.id);
    await db.user.update({ where: { id }, data: { active } });
    return notify({ id });
  }
  @Post("ledger") async ledger(@Req() r: Request, @Body() b: unknown) {
    const { u, branch } = await context(r);
    allow(staff(u));
    const { kind, label, amount } = z
      .object({
        kind: z.enum(["Credit", "Repayment", "Expense", "Supplier"]),
        label: z.string().trim().min(2).max(90),
        amount: z.int().min(0).max(100000000),
      })
      .parse(b);
    if (kind === "Supplier" ? amount !== 0 : amount === 0)
      throw new BadRequestException(
        "Use zero for suppliers and a positive amount for financial entries",
      );
    return notify(
      await db.event.create({
        data: {
          branch,
          actor: u.id,
          kind,
          label,
          amount: kind === "Repayment" ? -amount : amount,
        },
      }),
    );
  }
  @Post("purchases") async purchaseOrder(
    @Req() r: Request,
    @Body() body: unknown,
  ) {
    const { u, branch } = await context(r);
    return notify(await purchase(u, branch, body));
  }
  @Post("stock") async change(@Req() r: Request, @Body() b: unknown) {
    const { u, branch, stores } = await context(r);
    allow(manage(u));
    const { sku, qty, target, price, cost, category, name, tax, expiry } = z
      .object({
        sku: z.string().trim().min(1).max(32),
        qty: z.int().min(-10000).max(10000),
        target: z.int().positive().optional(),
        price: z.int().positive().max(10000000).optional(),
        cost: z.int().nonnegative().max(10000000).optional(),
        category: z.string().trim().min(1).max(40).optional(),
        name: z.string().trim().min(1).max(100).optional(),
        tax: z.int().min(0).max(100).optional(),
        expiry: z.iso.date().optional(),
      })
      .parse(b);
    return notify(
      await db.$transaction(async (t) => {
        const where = { branch_sku: { branch, sku } },
          item = await t.stock.findUnique({ where });
        if (target) {
          if (item?.expiry && item.expiry.getTime() <= Date.now())
            throw new BadRequestException(
              "Expired items cannot be transferred",
            );
          allow(
            qty > 0 &&
              target !== branch &&
              stores.some(
                (s) =>
                  s.id === target &&
                  s.org === stores.find((a) => a.id === branch)?.org,
              ),
          );
          const dest = await t.stock.findUniqueOrThrow({
            where: { branch_sku: { branch: target, sku } },
          });
          if (dest.name !== item?.name)
            throw new BadRequestException("Destination SKU mismatch");
          await t.stock.update({
            where: { branch_sku: { branch: target, sku } },
            data: {
              qty: { increment: qty },
              expiry:
                item.expiry && (!dest.expiry || item.expiry < dest.expiry)
                  ? item.expiry
                  : undefined,
            },
          });
          await t.event.create({
            data: {
              branch: target,
              actor: u.id,
              kind: "Transfer in",
              label: sku,
              amount: qty,
            },
          });
        }
        const delta = target ? -qty : qty;
        if (item) {
          if (item.qty + delta < 0)
            throw new BadRequestException("Insufficient stock");
          const mutation = await t.stock.updateMany({
            where: { branch, sku, qty: { gte: Math.max(0, -delta) } },
            data: {
              qty: { increment: delta },
              price,
              tax,
              cost,
              expiry: expiry ? new Date(expiry) : undefined,
            },
          });
          if (!mutation.count)
            throw new BadRequestException(
              "Inventory changed. Refresh and retry",
            );
        } else {
          if (!name || !price || !category || delta < 0)
            throw new BadRequestException("Check new product");
          await t.stock.create({
            data: {
              sku,
              branch,
              name,
              category,
              icon: "📦",
              qty,
              price,
              cost: cost ?? 0,
              tax: tax ?? 0,
              expiry: expiry ? new Date(expiry) : null,
            },
          });
        }
        return t.event.create({
          data: {
            branch,
            actor: u.id,
            kind: target ? "Transfer out" : "Stock",
            label: sku,
            amount: delta,
          },
        });
      }),
    );
  }
  @Get("analytics") async insights(@Req() r: Request) {
    const { u, branch, stores } = await context(r);
    allow(manage(u));
    const sales = await db.sale.findMany({
      where: {
        branch: { in: stores.map((s) => s.id) },
        status: { in: ["Delivered", "Paid"] },
      },
      orderBy: { created: "asc" },
    });
    const comparison = stores.map((s) => ({
      name: s.name,
      revenue: sales
        .filter((x) => x.branch === s.id)
        .reduce((a, x) => a + x.total, 0),
    }));
    const rows = sales
      .filter((s) => s.branch === branch)
      .map((s) => ({
        day: new Date(+s.created + 19800000).toISOString().slice(0, 10),
        total: s.total,
        tax: s.tax,
        actor: s.actor,
        channel: s.payment,
        items: s.lines,
      }));
    const response = await fetch(
      (process.env.ML_URL || "http://127.0.0.1:8000") + "/analyse",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(rows),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok) throw new Error("Analytics failed");
    return { comparison, ...(await response.json()) };
  }
}
function notify<T>(value: T) {
  io.emit("changed");
  return value;
}
@Module({ controllers: [Api] })
class App {}
async function start() {
  const app = await NestFactory.create(App);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  app.enableCors({ origin: process.env.WEB_ORIGIN || "http://localhost:3000" });
  app.use(
    rateLimit({
      windowMs: 60000,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        status: 429,
        message: "Too many requests. Wait a minute and try again.",
      },
      limit: 180,
    }),
  );
  app.use(
    ["/api/login", "/api/register"],
    rateLimit({
      windowMs: 60000,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        status: 429,
        message: "Too many requests. Wait a minute and try again.",
      },
      limit: 15,
    }),
  );
  app.use(
    "/api/status",
    rateLimit({
      windowMs: 60000,
      limit: 30,
      message: { status: 429, message: "Wait before updating another order" },
    }),
  );
  io = new Server(app.getHttpServer(), {
    cors: { origin: process.env.WEB_ORIGIN || "http://localhost:3000" },
  });
  await app.listen(4000, "0.0.0.0");
  await schedule();
}
start();

import test from "node:test";
import assert from "node:assert/strict";
import { amounts, db } from "../apps/api/trade";
import { randomUUID } from "crypto";
const base = "http://127.0.0.1:4000/api/";
async function call(path: string, token = "", body?: any) {
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
const sessions = new Map<string, string>();
async function sign(id: string) {
  if (sessions.has(id)) return sessions.get(id)!;
  const r = await call("login", "", { id, password: "Kirana@2026" });
  assert.equal(r.status, 201);
  sessions.set(id, r.data.token);
  return r.data.token as string;
}
test("inclusive tax after discount", () =>
  assert.deepEqual(amounts([{ tax: 5, price: 10500, qty: 2 }], 10), {
    tax: 900,
    total: 18900,
    discount: 2100,
  }));
test("branch isolation, rollback, simultaneous checkout, retry, delivery and reversal", async () => {
  assert.equal((await call("workspace")).status, 401);
  const owner = await sign("owner"),
    customer = await sign("customer"),
    rider = await sign("rider");
  assert.equal((await call("workspace?branch=4", owner)).status, 403);
  assert.equal((await call("stock", customer, {})).status, 403);
  const sku = randomUUID().slice(0, 12);
  assert.equal(
    (
      await call("stock", owner, {
        sku,
        name: "Trial",
        qty: 1,
        price: 6900,
        category: "Test",
      })
    ).status,
    201,
  );
  const order = {
    id: randomUUID(),
    items: [{ sku, qty: 1 }],
    payment: "COD",
    address: "Test street 12",
  };
  assert.equal(
    (await call("sales", customer, { ...order, items: [] })).status,
    400,
  );
  assert.equal(
    (
      await call("sales", customer, {
        ...order,
        items: [...order.items, { sku: "zz-missing", qty: 1 }],
      })
    ).status,
    409,
  );
  const results = await Promise.all(
    [order, { ...order, id: randomUUID() }].map((b) =>
      call("sales", customer, b),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const id = results.find((r) => r.status === 201)!.data.id;
  assert.equal((await call("sales", customer, { ...order, id })).status, 201);
  const status = (token: string, status: string, otp?: string) =>
    call("status", token, { id, status, otp });
  assert.equal((await status(owner, "Packed")).status, 201);
  assert.equal((await status(rider, "On route")).status, 201);
  assert.equal((await status(rider, "Delivered", "000000")).status, 403);
  const s = (await call("workspace", customer)).data.orders.find(
    (s: any) => s.id === id,
  );
  assert.equal((await status(rider, "Delivered", s.otp)).status, 201);
  assert.equal((await status(owner, "Refunded")).status, 201);
  assert.equal((await status(owner, "Refunded")).status, 403);
  assert.equal((await db.stock.findFirstOrThrow({ where: { sku } })).qty, 1);
  assert.equal((await call("analytics", owner)).data.chart.length, 30);
});
test("reserved split bill and branch transfer", async () => {
  const owner = await sign("owner");
  const sku = randomUUID().slice(0, 12);
  for (const branch of [1, 2])
    assert.equal(
      (
        await call("stock?branch=" + branch, owner, {
          sku,
          name: "Pack",
          category: "Tea",
          price: 10000,
          qty: 2,
        })
      ).status,
      201,
    );
  assert.equal(
    (await call("stock", owner, { sku, qty: 1, target: 2 })).status,
    201,
  );
  assert.equal(
    (await db.stock.findFirstOrThrow({ where: { sku, branch: 2 } })).qty,
    3,
  );
  const id = randomUUID();
  const body = {
    id,
    items: [{ sku, qty: 1 }],
    payment: "Cash + UPI",
    reserve: true,
    cash: 4000,
  };
  assert.equal(
    (await call("sales", owner, { ...body, expected: 5 })).status,
    409,
  );
  assert.equal((await call("sales", owner, body)).status, 201);
  assert.equal(
    (await db.sale.findUniqueOrThrow({ where: { id } })).status,
    "Reserved",
  );
  assert.equal(
    (await call("status", owner, { id, status: "Paid" })).status,
    201,
  );
  assert.equal(
    (await db.stock.findFirstOrThrow({ where: { sku, branch: 1 } })).qty,
    0,
  );
});
test("purchase receipts apply only once", async () => {
  const token = await sign("manager");
  const p = await call("purchases", token, {
    supplier: "Distributor",
    sku: "8900000000001",
    qty: 3,
  });
  assert.equal(p.status, 201);
  const r = await Promise.all(
    [1, 2].map(() => call("purchases", token, { receive: p.data.id })),
  );
  assert.equal(r.filter((x) => x.status === 201).length, 1);
});

test("invalid credentials and rejected privilege escalation", async () => {
  assert.equal(
    (await call("login", "", { id: "owner", password: "invalidpass" })).status,
    401,
  );
  const reg = await call("register", "", {
    id: randomUUID(),
    password: "CustomerPassword",
    role: "admin",
  });
  assert.equal((await call("workspace", reg.data.token)).data.role, "customer");
});

test("ambiguous or malformed branch parameters", async () => {
  const t = await sign("owner");
  for (const q of ["-1", "1.0", "1&branch=2"])
    assert.equal((await call("workspace?branch=" + q, t)).status, 400);
});

test("cashier and customer financial visibility", async () => {
  for (const role of ["cashier", "customer"]) {
    const t = await sign(role),
      w = (await call("workspace", t)).data;
    assert.ok(w.stock.length);
    assert.ok(w.stock.every((i: any) => !("cost" in i)));
    assert.equal((await call("analytics", t)).status, 403);
  }
});

test("duplicate basket lines cannot bypass quantity limits", async () => {
  const item = { sku: "8900000000000", qty: 60 };
  assert.equal(
    (
      await call("sales", await sign("cashier"), {
        id: randomUUID(),
        payment: "Cash",
        items: [item, item],
      })
    ).status,
    400,
  );
});

test("online buyers cannot grant themselves manual discounts", async () => {
  const t = await sign("customer");
  for (const extra of [
    { discount: 40 },
    { reserve: true },
    { payment: "Cash" },
    { coupon: "UNKNOWN" },
  ])
    assert.equal(
      (
        await call("sales", t, {
          id: randomUUID(),
          items: [{ sku: "8900000000000", qty: 1 }],
          address: "Example Lane",
          payment: "COD",
          ...extra,
        })
      ).status,
      400,
    );
});

test("expired goods cannot be sold or transferred", async () => {
  const t = await sign("owner"),
    sku = randomUUID().slice(0, 12);
  await call("stock", t, {
    sku,
    name: "Old",
    category: "Milk",
    price: 100,
    expiry: "2000-01-01",
    qty: 4,
  });
  assert.equal(
    (
      await call("sales", t, {
        id: randomUUID(),
        payment: "Cash",
        items: [{ sku, qty: 1 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (await call("stock", t, { sku, target: 2, qty: 1 })).status,
    400,
  );
});

test("parallel retries deduct stock only once and reject changed baskets", async () => {
  const t = await sign("cashier"),
    sku = "8900000000000",
    count = async () =>
      (await db.stock.findFirstOrThrow({ where: { branch: 1, sku } })).qty;
  const before = await count(),
    sale = { id: randomUUID(), items: [{ sku, qty: 1 }], payment: "Cash" };
  const results = await Promise.all([1, 2].map(() => call("sales", t, sale)));
  assert.ok(results.every((r) => r.status === 201));
  assert.equal(await count(), before - 1);
  assert.equal(
    (await call("sales", t, { ...sale, items: [{ sku, qty: 2 }] })).status,
    409,
  );
});

test("cancelling an online order restores inventory exactly once", async () => {
  const t = await sign("customer"),
    id = randomUUID(),
    sku = "8900000000000",
    count = async () =>
      (await db.stock.findFirstOrThrow({ where: { branch: 1, sku } })).qty;
  const before = await count();
  assert.equal(
    (
      await call("sales", t, {
        id,
        items: [{ sku, qty: 1 }],
        payment: "COD",
        address: "Test lane",
      })
    ).status,
    201,
  );
  const cancel = () => call("status", t, { id, status: "Cancelled" });
  assert.equal((await cancel()).status, 201);
  assert.equal((await cancel()).status, 403);
  assert.equal(await count(), before);
});

test("simultaneous stock corrections cannot produce negative inventory", async () => {
  const t = await sign("owner"),
    sku = randomUUID().slice(0, 12);
  await call("stock", t, {
    sku,
    name: "Single",
    category: "Tea",
    price: 100,
    qty: 1,
  });
  const rs = await Promise.all(
    [1, 2].map(() => call("stock", t, { sku, qty: -1 })),
  );
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 400]);
});

test("ledger sign conventions and invalid amounts", async () => {
  const t = await sign("cashier");
  for (const [kind, amount] of [
    ["Supplier", 2],
    ["Credit", 0],
    ["Expense", -1],
  ])
    assert.equal(
      (await call("ledger", t, { label: "Sample", kind, amount })).status,
      400,
    );
  assert.equal(
    (
      await call("ledger", t, {
        label: "Sample",
        kind: "Repayment",
        amount: 100,
      })
    ).data.amount,
    -100,
  );
});

test("suspension invalidates an existing session immediately", async () => {
  const admin = await sign("admin"),
    id = "buyer155",
    t = await sign(id);
  try {
    await call("users", admin, { id, active: false });
    assert.equal((await call("workspace", t)).status, 401);
  } finally {
    await call("users", admin, { id, active: true });
  }
});

test("admins cannot suspend their own account", async () => {
  assert.equal(
    (await call("users", await sign("admin"), { id: "admin", active: false }))
      .status,
    403,
  );
});

test("invalid split payment rolls back reserved stock", async () => {
  const t = await sign("owner"),
    sku = "8900000000000",
    count = async () =>
      (await db.stock.findFirstOrThrow({ where: { branch: 1, sku } })).qty;
  const before = await count();
  for (const cash of [0, 9999999])
    assert.equal(
      (
        await call("sales", t, {
          id: randomUUID(),
          payment: "Cash + UPI",
          cash,
          items: [{ sku, qty: 1 }],
        })
      ).status,
      400,
    );
  assert.equal(await count(), before);
});

test("delivery jobs conceal addresses and codes before pickup", async () => {
  const t = await sign("customer"),
    id = randomUUID();
  await call("sales", t, {
    id,
    items: [{ sku: "8900000000000", qty: 1 }],
    address: "Private address",
    payment: "COD",
  });
  await call("status", await sign("cashier"), { id, status: "Packed" });
  const job = (await call("workspace", await sign("rider"))).data.orders.find(
    (s: any) => s.id === id,
  );
  assert.equal(job.address, "");
  assert.equal(job.otp, undefined);
  assert.equal(job.actor, undefined);
});

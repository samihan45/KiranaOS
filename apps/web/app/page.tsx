"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import {
  ArrowRight,
  ShoppingBag,
  Store,
  Truck,
  Moon,
  Sun,
  Search,
  LogOut,
  Heart,
  Check,
  Printer,
  MapPin,
  ScanBarcode,
  ChartNoAxesCombined,
  Package,
  Wallet,
  Shield,
  Settings,
  ReceiptText,
} from "lucide-react";
import { AreaChart, Area, Tooltip, XAxis, ResponsiveContainer } from "recharts";
import { Camera, Import, Nearby } from "./tools";
import { set as storeValue, del, keys } from "idb-keyval";
import { io } from "socket.io-client";
type Row = Record<string, any>;
const base = process.env.NEXT_PUBLIC_API || "http://localhost:4000";
const storeClock = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
function storeTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? storeClock.format(date) + " IST"
    : "Date unavailable";
}
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
const money = (v: number) => (v == null ? "—" : rupees.format(v / 100));
const pages: Row = {
  Overview: ChartNoAxesCombined,
  Shop: ShoppingBag,
  Billing: ScanBarcode,
  Inventory: Package,
  Orders: ReceiptText,
  Ledger: Wallet,
  Delivery: Truck,
  Users: Shield,
  Settings,
};
const words: Row = {
  हिन्दी: "सारांश दुकान बिलिंग स्टॉक ऑर्डर खाता डिलीवरी सदस्य सेटिंग्स",
  मराठी: "आढावा दुकान बिलिंग साठा ऑर्डर खाते वितरण सदस्य सेटिंग्ज",
};
async function request(path: string, data?: Row) {
  const token = sessionStorage.token;
  const res = await fetch(base + "/api/" + path, {
    signal: AbortSignal.timeout(20000),
    method: data ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      "Content-Type": "application/json",
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await res.json().catch(() => null);
  if (
    res.status === 401 &&
    token &&
    sessionStorage.token === token &&
    path !== "login"
  ) {
    sessionStorage.removeItem("token");
    location.reload();
  }
  if (!res.ok) throw Error(result?.message || "Try again later");
  if (result == null)
    throw Error(
      data
        ? "Unexpected response. Check the record before retrying."
        : "Service returned no data.",
    );
  return result;
}
function save(rows: Row[]) {
  if (!rows.length) return;
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        [
          columns,
          ...rows.map((row) =>
            columns.map((key) =>
              Object.prototype.hasOwnProperty.call(row, key)
                ? (row[key] ?? "")
                : "",
            ),
          ),
        ]
          .map((row) =>
            row
              .map(
                (v) =>
                  '"' +
                  (typeof v === "string"
                    ? v.replace(/^\s*[=+@-]/, "'$&")
                    : String(v)
                  ).replaceAll('"', '""') +
                  '"',
              )
              .join(","),
          )
          .join("\n"),
      ],
      { type: "text/csv" },
    ),
  );
  a.download = "KiranaOS.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}
function form(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
}
export default function Home() {
  const [dark, theme] = useState(false),
    [lang, language] = useState("English"),
    [demo, setDemo] = useState(false),
    [reg, register] = useState(false);
  const [data, set] = useState<Row>(),
    [analytics, report] = useState<Row>(),
    [view, show] = useState(""),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  const [q, search] = useState(""),
    [cat, filter] = useState("All"),
    [cart, fill] = useState<Record<string, number>>({}),
    [stars, star] = useState<string[]>([]),
    [receipt, print] = useState<Row>(),
    [off, discount] = useState(0),
    [coupon, code] = useState(""),
    [held, hold] = useState<Record<string, number>>({}),
    [low, flag] = useState(false);
  const [address, setAddress] = useState("");
  const [heldDiscount, setHeldDiscount] = useState(0);
  const [cashInput, setCashInput] = useState("");
  const cashPaise = Math.round(Number(cashInput) * 100);
  const [pay, payment] = useState("Cash");
  const key = useRef(""),
    seq = useRef(0);
  const role = data?.role,
    branch = data?.branch,
    customer = role === "customer",
    rider = role === "rider",
    manager = ["admin", "owner", "manager"].includes(role);
  const tabs = customer
    ? ["Shop", "Orders"]
    : rider
      ? ["Delivery"]
      : manager
        ? [
            "Overview",
            "Billing",
            "Inventory",
            "Orders",
            "Ledger",
            ...(role === "admin" ? ["Users"] : []),
          ]
        : ["Billing", "Orders", "Ledger"];
  const page = view || tabs[0],
    products: Row[] = data?.stock || [],
    orders: Row[] = data?.orders || [],
    events: Row[] = data?.events || [];
  const api = (path: string, b = branch) => path + (b ? "?branch=" + b : "");
  function error(e: any) {
    say(e.message);
  }
  async function load(b?: number) {
    const tick = ++seq.current;
    const next = await request(api("workspace", b));
    if (tick !== seq.current) return;
    set(next);
    if (["owner", "manager", "admin"].includes(next.role)) {
      request(api("analytics", next.branch))
        .then((a) => {
          if (tick === seq.current) report(a);
        })
        .catch((e) => {
          if (tick === seq.current) {
            report({ failed: true });
            error(e);
          }
        });
    }
  }
  useEffect(() => {
    try {
      theme(localStorage.dark === "true");
      language(localStorage.language || "English");
    } catch {
      say("Using default preferences.");
    }
    request("health")
      .then((r) => setDemo(r.demo))
      .catch(error);
    if (sessionStorage.token) load().catch(error);
  }, []);
  useEffect(() => {
    if (!branch) return;
    const socket = io(base);
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(() => load(branch).catch(error), 350);
    }
    socket.on("changed", refresh);
    socket.io.on("reconnect", refresh);
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem("stars" + data?.id) || "[]",
      );
      star(
        Array.isArray(saved) ? saved.filter((v) => typeof v === "string") : [],
      );
    } catch {
      star([]);
      say("Saved items could not be loaded.");
    }
    return () => {
      clearTimeout(timer);
      socket.io.off("reconnect", refresh);
      socket.disconnect();
    };
  }, [branch]);
  useEffect(() => {
    if (msg) {
      const timer = setTimeout(() => say(""), 4500);
      return () => clearTimeout(timer);
    }
  }, [msg]);
  async function signin(body: Row, action = "login") {
    lock(true);
    try {
      const auth = await request(action, body);
      if (typeof auth.token !== "string" || !auth.token)
        throw Error("Sign-in response missing session token.");
      sessionStorage.token = auth.token;
      await load();
    } catch (e) {
      error(e);
    } finally {
      lock(false);
    }
  }
  async function post(path: string, body: Row) {
    if (busy) return;
    lock(true);
    try {
      const r = await request(api(path), body);
      if (path === "sales") {
        setAddress("");
        fill({});
        setCashInput("");
        discount(0);
        code("");
        key.current = "";
        findOrder("");
        chooseState("");
        setMethod("");
        setPending(false);
        show("Orders");
      }
      say("Saved successfully");
      await load(branch);
      return r;
    } catch (e) {
      error(e);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    if (!branch || !data) return;
    const prefix = "paid:" + branch + ":" + data.id + ":";
    let stopped = false,
      running = false;
    async function flush() {
      if (stopped || running || !navigator.onLine) return;
      running = true;
      try {
        let synced = 0,
          failed = 0;
        for (const k of await keys()) {
          if (stopped) return;
          if (typeof k !== "string" || !k.startsWith(prefix)) continue;
          try {
            await request(api("status", branch), {
              id: k.slice(prefix.length),
              status: "Paid",
            });
            await del(k);
            synced++;
          } catch {
            failed++;
          }
        }
        if (stopped) return;
        if (synced || failed)
          say(synced + " payments synced · " + failed + " need reconciliation");
        if (synced) await load(branch).catch(error);
      } catch {
        if (!stopped) say("Cannot read queued payments. Check device storage.");
      } finally {
        running = false;
      }
    }
    flush();
    window.addEventListener("online", flush);
    return () => {
      stopped = true;
      window.removeEventListener("online", flush);
    };
  }, [branch]);
  useEffect(() => {
    if (!receipt) return;
    const trigger = document.activeElement;
    const dialog = document.getElementById("invoice");
    dialog?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, [receipt]);
  const selected = products.filter((p) => cart[p.sku] > 0);
  const selectedSkus = new Set(selected.map((p) => p.sku));
  const missing = Object.keys(cart).filter(
    (sku) => cart[sku] > 0 && !selectedSkus.has(sku),
  );
  const pct = customer ? (coupon === "LOCAL10" ? 10 : 0) : off;
  const unavailable = selected.some(
    (p) =>
      p.qty < cart[p.sku] || (p.expiry && Date.parse(p.expiry) <= Date.now()),
  );
  const gross = selected.reduce((v, p) => v + p.price * cart[p.sku], 0);
  const total = selected.reduce((a, p) => {
    const v = p.price * cart[p.sku];
    return a + v - Math.round((v * pct) / 100);
  }, 0);
  function adjust(p: Row, n: number) {
    if (n > 0 && !cart[p.sku] && selected.length >= 50)
      return say("Limit of 50 products per bill. Start a second bill.");
    if (n > 0 && (!p.qty || (p.expiry && Date.parse(p.expiry) <= Date.now()))) {
      say("Product unavailable");
      return;
    }
    key.current = "";
    fill((c) => ({
      ...c,
      [p.sku]:
        n < 0
          ? Math.max(0, (c[p.sku] || 0) + n)
          : Math.min(100, p.qty, (c[p.sku] || 0) + n),
    }));
  }
  const [query, findOrder] = useState("");
  const [state, chooseState] = useState("");
  const orderTerm = query.trim().toLowerCase();
  const [method, setMethod] = useState("");
  const methods = [...new Set<string>(orders.map((o) => o.payment))];
  const searchResults = !orderTerm
    ? orders
    : orders.filter((s) =>
        [
          s.id,
          s.payment,
          ...(rider ? [s.address] : []),
          ...s.lines.flatMap((line: Row) => [line.name, line.sku]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(orderTerm),
      );
  const [pending, setPending] = useState(false);
  const results = method
    ? searchResults.filter((o) => o.payment === method)
    : searchResults;
  const unanswered = results.filter((o) => o.ticket && !o.reply);
  const searchedOrders = pending ? unanswered : results;
  const statusCounts = new Map<string, number>();
  for (const order of searchedOrders)
    statusCounts.set(order.status, (statusCounts.get(order.status) ?? 0) + 1);
  const [orderLimit, setOrderLimit] = useState(25);
  useEffect(() => setOrderLimit(25), [branch, query, state, pending, method]);
  const [queueSort, sortQueue] = useState("");
  const visibleOrders = searchedOrders.filter(
    (s) => !state || state === s.status,
  );
  if (queueSort === "old")
    visibleOrders.sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
  if (queueSort === "value") visibleOrders.sort((a, b) => b.total - a.total);
  const history = new Set(
    orders
      .filter((s) => s.status === "Delivered")
      .flatMap((s) => s.lines.map((l: Row) => l.sku)),
  );
  const normalize = (s: string) =>
    s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const [limit, more] = useState(40);
  useEffect(() => more(40), [q, cat, branch, page]);
  const [sort, orderBy] = useState("");
  const [available, availability] = useState(false);
  const [stockFilter, filterStock] = useState("");
  const terms = q.trim().split(/\s+/).map(normalize).filter(Boolean);
  function matchesProduct(p: Row) {
    if (!terms.length) return !q.trim() || p.sku === q.trim();
    const fields = [p.name, p.sku, p.category ?? ""].map(normalize);
    return terms.every((term) => fields.some((field) => field.includes(term)));
  }
  const savedSkus = new Set(stars);
  const suggestedSkus = new Set(data?.suggestions ?? []);
  const matching = products.filter(
    (p) =>
      (!available ||
        page === "Inventory" ||
        (p.qty > 0 && (!p.expiry || Date.parse(p.expiry) > Date.now()))) &&
      (cat === "All" ||
        cat === p.category ||
        (cat === "For you" && suggestedSkus.has(p.sku)) ||
        (cat === "Buy again" && history.has(p.sku)) ||
        (cat === "Saved" && savedSkus.has(p.sku))) &&
      matchesProduct(p) &&
      (page !== "Inventory" ||
        !stockFilter ||
        (stockFilter === "due"
          ? p.qty > 0 &&
            p.expiry &&
            Date.parse(p.expiry) > Date.now() &&
            Date.parse(p.expiry) <= Date.now() + 259200000
          : stockFilter === "empty"
            ? p.qty === 0
            : p.expiry && Date.parse(p.expiry) <= Date.now())) &&
      (!low || page !== "Inventory" || p.qty < 10),
  );
  const [stockSort, setStockSort] = useState("");
  if (page === "Inventory") {
    if (stockSort === "qty") matching.sort((a, b) => a.qty - b.qty);
    if (stockSort === "expiry") {
      const expiry = (p: Row) => (p.expiry ? Date.parse(p.expiry) : Infinity);
      matching.sort((a, b) => expiry(a) - expiry(b));
    }
  } else if (sort)
    matching.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "low"
          ? a.price - b.price
          : b.price - a.price,
    );
  const brand = (
    <strong className="brand">
      <img width="33" height="33" alt="" src="/mark.svg" />
      Kirana<span>OS</span>
    </strong>
  );
  const toggle = (
    <button
      title="Switch theme"
      onClick={() => {
        try {
          localStorage.dark = String(!dark);
        } catch {
          say("Theme changed for this session only.");
        }
        theme(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  const [roleFilter, setRoleFilter] = useState("");
  const [accountState, setAccountState] = useState("");
  const [activityQuery, searchActivity] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const activity = events.filter(
    (event) =>
      (!kindFilter || kindFilter === event.kind) &&
      [event.actor, event.kind, event.label]
        .join(" ")
        .toLowerCase()
        .includes(activityQuery.trim().toLowerCase()),
  );
  const [accountQuery, findAccount] = useState("");
  const balances: Record<string, number> = Object.create(null);
  for (const e of events)
    if (["Repayment", "Credit"].includes(e.kind))
      balances[e.label] = (balances[e.label] || 0) + e.amount;
  const org = data?.stores.find((store: Row) => store.id === branch)?.org;
  const destinations: Row[] =
    !data || org == null
      ? []
      : data.stores.filter(
          (store: Row) => store.id !== branch && store.org === org,
        );
  const finder = (
    <div className="search">
      <Camera
        onRead={(v) => {
          filter("All");
          search(v);
        }}
      />
      <Search />
      <input
        id="search"
        type="search"
        aria-label="Product name, category or barcode"
        placeholder="Search products or scan barcode"
        value={q}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.nativeEvent.isComposing &&
            q.trim() &&
            page !== "Inventory"
          ) {
            const item =
              matching.find((p) => p.sku === q.trim()) ??
              (matching.length === 1 ? matching[0] : undefined);
            if (!item) return;
            e.preventDefault();
            adjust(item, 1);
            search("");
          }
        }}
      />
    </div>
  );
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.repeat && ["F8", "F9", "F10"].includes(e.key)) {
        e.preventDefault();
        return;
      }
      const id: Row = {
        F2: "search",
        F8: "hold",
        F9: "checkout",
        F10: "print",
      };
      if (e.key === "Escape") {
        print(undefined);
        return;
      }
      if (document.getElementById("print") && e.key !== "F10") return;
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "k" &&
        document.getElementById("search")
      ) {
        e.preventDefault();
        document.getElementById("search")?.focus();
        return;
      }
      const el = document.getElementById(id[e.key]);
      if (el) {
        e.preventDefault();
        e.key === "F2" ? el.focus() : el.click();
      }
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  return (
    <div className={dark ? "dark root" : "root"}>
      {msg && (
        <button className="toast" role="status" onClick={() => say("")}>
          {msg}
        </button>
      )}
      {!data ? (
        <main className="intro">
          <header>
            {brand}
            {toggle}
          </header>
          <section className="hero">
            <div>
              <small>NEIGHBOURHOOD RETAIL / PUNE</small>
              <h1>
                One shelf.
                <br />
                Every <em>sale.</em>
              </h1>
              <p>
                From the first milk delivery to the last counter bill. Shop
                locally, manage stock and track every order in one place.
              </p>
              <div className="row">
                <span>
                  <ShoppingBag /> Shop
                </span>
                <span>
                  <Store /> Sell
                </span>
                <span>
                  <Truck /> Deliver
                </span>
              </div>
            </div>
            <article>
              <h2>{reg ? "Create customer account" : "Welcome back"}</h2>
              <form
                onSubmit={(e) => signin(form(e), reg ? "register" : "login")}
              >
                <label>
                  Username
                  <input
                    name="id"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    pattern={"[a-z0-9_\\-]{4,40}"}
                    maxLength={40}
                    aria-describedby="username-help"
                    required
                    minLength={4}
                    placeholder="Your username"
                  />
                  <small id="username-help">
                    4–40 lowercase letters, digits, underscores or hyphens
                  </small>
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    maxLength={120}
                    autoComplete={reg ? "new-password" : "current-password"}
                    type="password"
                    required
                    minLength={8}
                    placeholder="8 or more characters"
                  />
                </label>
                <button className="primary" disabled={busy}>
                  {reg ? "Create account" : "Sign in"}
                  <ArrowRight />
                </button>
              </form>
              <button onClick={() => register(!reg)}>
                {reg ? "Back to sign in" : "New shopper? Create account"}
              </button>
              {demo && (
                <>
                  <hr />
                  <small>EXPLORE DEMO WORKSPACES</small>
                  <div className="row">
                    {[
                      "owner",
                      "customer",
                      "cashier",
                      "manager",
                      "rider",
                      "admin",
                    ].map((id) => (
                      <button
                        disabled={busy}
                        key={id}
                        onClick={() => signin({ id, password: "Kirana@2026" })}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </article>
          </section>
        </main>
      ) : (
        <div className="shell">
          <aside>
            {brand}
            <nav>
              {[...tabs, "Settings"].map((t) => {
                const Icon = pages[t];
                return (
                  <button
                    key={t}
                    aria-current={page === t ? "page" : undefined}
                    className={page === t ? "active" : ""}
                    onClick={() => {
                      show(t);
                      search("");
                      filter("All");
                    }}
                  >
                    <Icon />
                    {words[lang]?.split(" ")[Object.keys(pages).indexOf(t)] ||
                      t}
                  </button>
                );
              })}
            </nav>
            <button
              onClick={() => {
                sessionStorage.removeItem("token");
                location.reload();
              }}
            >
              <LogOut />
              Sign out
            </button>
          </aside>
          <main>
            <header>
              <div>
                <small>
                  {role} / {data.id}
                </small>
                <h2>{page}</h2>
              </div>
              <div className="row">
                <select
                  aria-label="Store"
                  disabled={busy}
                  value={branch}
                  onChange={(e) => {
                    if (
                      (Object.values(cart).some(Boolean) ||
                        Object.values(held).some(Boolean)) &&
                      !confirm(
                        "Switch stores and discard current and held baskets?",
                      )
                    )
                      return;
                    report(undefined);
                    fill({});
                    hold({});
                    discount(0);
                    setHeldDiscount(0);
                    setCashInput("");
                    key.current = "";
                    load(+e.target.value).catch(error);
                  }}
                >
                  {data.stores.map((s: Row) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {toggle}
              </div>
            </header>
            {page === "Overview" &&
              (analytics?.failed ? (
                <article>
                  Analytics unavailable.{" "}
                  <button
                    onClick={() => {
                      report(undefined);
                      load(branch).catch(error);
                    }}
                  >
                    Retry
                  </button>
                </article>
              ) : analytics ? (
                <Overview a={analytics} products={products} events={events} />
              ) : (
                <article>Loading store analytics…</article>
              ))}
            {["Shop", "Billing"].includes(page) && (
              <div className="split">
                <section>
                  {customer && (
                    <div className="banner">
                      <small>YOUR LOCAL MARKET</small>
                      <h2>Fresh finds, closer to home.</h2>Save 10% with{" "}
                      <b>LOCAL10</b> at checkout.
                      <div style={{ color: "var(--fg)", marginTop: 14 }}>
                        <Nearby
                          stores={data.stores}
                          choose={(b) => {
                            fill({});
                            key.current = "";
                            load(b).catch(error);
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="row">
                    {finder}
                    <select
                      aria-label="Sort products"
                      value={sort}
                      onChange={(e) => orderBy(e.target.value)}
                    >
                      <option value="">Default order</option>
                      <option value="low">Price ↑</option>
                      <option value="high">Price ↓</option>
                      <option value="name">Name A–Z</option>
                    </select>
                  </div>
                  <div className="chips">
                    <button
                      aria-pressed={available}
                      className={available ? "active" : ""}
                      onClick={() => availability(!available)}
                    >
                      In stock
                    </button>
                    {[
                      "All",
                      ...(customer ? ["For you", "Saved", "Buy again"] : []),
                      ...new Set(products.map((p) => p.category)),
                    ].map((c) => (
                      <button
                        key={c}
                        aria-pressed={cat === c}
                        className={cat === c ? "active" : ""}
                        onClick={() => filter(c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <small role="status">{matching.length} matches</small>
                  <div className="grid">
                    {matching.slice(0, limit).map((p) => {
                      const expired =
                        p.expiry && Date.parse(p.expiry) < Date.now();
                      return (
                        <article key={p.sku} className="product">
                          <div className="icon">{p.icon}</div>
                          {customer && (
                            <button
                              className="heart"
                              aria-label={"Save " + p.name}
                              aria-pressed={savedSkus.has(p.sku)}
                              onClick={() => {
                                const a = savedSkus.has(p.sku)
                                  ? stars.filter((s) => s !== p.sku)
                                  : [...stars, p.sku];
                                star(a);
                                try {
                                  localStorage.setItem(
                                    "stars" + data.id,
                                    JSON.stringify(a),
                                  );
                                } catch {
                                  say(
                                    "Saved items changed for this session only.",
                                  );
                                }
                              }}
                            >
                              <Heart
                                fill={
                                  savedSkus.has(p.sku) ? "currentColor" : "none"
                                }
                              />
                            </button>
                          )}
                          <b>{p.name}</b>
                          <small>
                            {expired ? "Expired" : p.qty + " available"}
                          </small>
                          <section>
                            {money(p.price)}
                            <button
                              disabled={
                                expired ||
                                p.qty < 1 ||
                                (cart[p.sku] || 0) >= Math.min(p.qty, 100)
                              }
                              onClick={() => adjust(p, 1)}
                            >
                              {cart[p.sku] ? "+ Add · " + cart[p.sku] : "+ Add"}
                            </button>
                          </section>
                        </article>
                      );
                    })}
                  </div>
                  {!matching.length && (
                    <article>
                      No products found.
                      <button
                        onClick={() => {
                          filter("All");
                          search("");
                          availability(false);
                        }}
                      >
                        Reset filters
                      </button>
                    </article>
                  )}
                  {matching.length > limit && (
                    <button onClick={() => more((n) => n + 40)}>
                      Show more · {matching.length - limit} remaining
                    </button>
                  )}
                </section>
                {total > 0 && (
                  <button
                    className="quick primary"
                    onClick={() => {
                      const basket = document.getElementById("basket");
                      basket?.focus({ preventScroll: true });
                      basket?.scrollIntoView({ block: "start" });
                    }}
                  >
                    View basket · {money(total)}
                  </button>
                )}
                <article
                  tabIndex={-1}
                  aria-label={customer ? "Your basket" : "Current bill"}
                  id="basket"
                  className="basket"
                >
                  <h3>
                    <ShoppingBag /> {customer ? "Your basket" : "Current bill"}
                  </h3>
                  {selected.length > 0 && (
                    <section>
                      {selected.reduce((a, p) => a + cart[p.sku], 0)} units ·{" "}
                      {selected.length}/50 products
                      <button
                        onClick={() => {
                          if (confirm("Clear this basket?")) {
                            fill({});
                            setCashInput("");
                            discount(0);
                            code("");
                            key.current = "";
                          }
                        }}
                      >
                        Clear
                      </button>
                    </section>
                  )}
                  {missing.length > 0 && (
                    <div role="alert">
                      Unavailable at this store · {missing.join(", ")}
                      <button
                        onClick={() => {
                          key.current = "";
                          fill(
                            Object.fromEntries(
                              Object.entries(cart).filter(
                                ([sku]) => !missing.includes(sku),
                              ),
                            ),
                          );
                        }}
                      >
                        Remove unavailable products
                      </button>
                    </div>
                  )}
                  {!selected.length && !missing.length && (
                    <p>Add an item to start.</p>
                  )}
                  {selected.map((p) => (
                    <section key={p.sku}>
                      <b>
                        {p.name}
                        <br />
                        {money(p.price * cart[p.sku])}
                        <small>
                          {p.expiry && Date.parse(p.expiry) <= Date.now()
                            ? "Expired · remove item"
                            : cart[p.sku] > p.qty
                              ? "Only " + p.qty + " available"
                              : money(p.price) + " each"}
                        </small>
                      </b>
                      <div className="row">
                        <button
                          aria-label={"Remove one " + p.name}
                          onClick={() => adjust(p, -1)}
                        >
                          −
                        </button>
                        {cart[p.sku]}
                        <button
                          aria-label={"Add one " + p.name}
                          disabled={
                            cart[p.sku] >= Math.min(100, p.qty) ||
                            Boolean(
                              p.expiry && Date.parse(p.expiry) <= Date.now(),
                            )
                          }
                          onClick={() => adjust(p, 1)}
                        >
                          +
                        </button>
                        <button
                          aria-label={"Remove all " + p.name}
                          onClick={() => adjust(p, -cart[p.sku])}
                        >
                          Remove
                        </button>
                      </div>
                    </section>
                  ))}
                  <form
                    onSubmit={(e) => {
                      const f = form(e);
                      if (customer) {
                        f.address = f.address.trim();
                        if (f.address.length < 6)
                          return say(
                            "Enter a delivery address of at least six characters.",
                          );
                      }
                      if (missing.length) return;
                      key.current ||= crypto.randomUUID();
                      post("sales", {
                        ...f,
                        id: key.current,
                        items: selected.map((p) => ({
                          sku: p.sku,
                          qty: cart[p.sku],
                        })),
                        discount: off,
                        expected: total,
                        reserve: f.reserve === "on",
                        cash: Math.round(+(f.cash || 0) * 100),
                        coupon,
                      });
                    }}
                  >
                    {customer ? (
                      <>
                        <input
                          required
                          minLength={6}
                          name="address"
                          maxLength={180}
                          aria-describedby="address-limit"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          autoComplete="street-address"
                          aria-label="Delivery address"
                          placeholder="Delivery address"
                        />
                        <small id="address-limit">
                          Minimum 6 characters · {180 - address.length} left
                        </small>
                        <input
                          aria-label="Coupon code"
                          aria-invalid={Boolean(coupon && !pct)}
                          value={coupon}
                          placeholder="Coupon code"
                          onChange={(e) =>
                            code(e.target.value.trim().toUpperCase())
                          }
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            code(coupon === "LOCAL10" ? "" : "LOCAL10")
                          }
                        >
                          {coupon === "LOCAL10"
                            ? "Remove coupon"
                            : "Apply LOCAL10"}
                        </button>
                        {coupon && (
                          <small role="status">
                            {pct
                              ? "10% discount applied"
                              : "Unknown coupon. Clear it or enter LOCAL10."}
                          </small>
                        )}
                        <input type="hidden" name="payment" value="COD" />
                      </>
                    ) : (
                      <>
                        <label>
                          Discount %
                          <input
                            type="number"
                            min="0"
                            max="50"
                            value={off}
                            onChange={(e) => discount(+e.target.value)}
                          />
                        </label>
                        <select
                          name="payment"
                          aria-label="Payment method"
                          value={pay}
                          onChange={(e) => {
                            payment(e.target.value);
                            setCashInput("");
                          }}
                        >
                          <option>Cash + UPI</option>
                          <option>Cash</option>
                          <option>UPI</option>
                          <option>Card</option>
                        </select>
                        {pay === "Cash" && total > 0 && (
                          <CashChange
                            key={JSON.stringify([branch, cart, off])}
                            total={total}
                          />
                        )}
                        {pay === "Cash + UPI" && (
                          <>
                            <input
                              key={branch}
                              aria-label="Cash portion in rupees"
                              min="0.01"
                              max={(total - 1) / 100}
                              value={cashInput}
                              onChange={(e) => setCashInput(e.target.value)}
                              name="cash"
                              required
                              type="number"
                              step=".01"
                              placeholder="Cash portion ₹"
                            />
                            <small role="status">
                              {cashPaise > 0 && cashPaise < total
                                ? "UPI due " + money(total - cashPaise)
                                : "Split the total between cash and UPI."}
                            </small>
                          </>
                        )}
                        <label>
                          <span>
                            <input name="reserve" type="checkbox" /> Reserve for
                            offline checkout
                          </span>
                        </label>
                        <button
                          id="hold"
                          disabled={
                            busy ||
                            (!Object.values(cart).some(Boolean) &&
                              !Object.values(held).some(Boolean))
                          }
                          type="button"
                          onClick={() => {
                            hold(cart);
                            setHeldDiscount(off);
                            setCashInput("");
                            discount(heldDiscount);
                            fill(held);
                            key.current = "";
                          }}
                        >
                          {Object.values(held).some(Boolean)
                            ? (Object.values(cart).some(Boolean)
                                ? "Swap with held bill"
                                : "Resume held bill") +
                              " · " +
                              Object.values(held).reduce((n, v) => n + v, 0) +
                              " held units"
                            : "Hold bill"}{" "}
                          · F8
                        </button>
                      </>
                    )}
                    <hr />
                    {gross > total && (
                      <>
                        <section>Subtotal {money(gross)}</section>
                        <section>Saved {money(gross - total)}</section>
                      </>
                    )}
                    <section>
                      Tax included<strong>{money(total)}</strong>
                    </section>
                    {unavailable && (
                      <p role="alert">
                        Availability changed. Check the quantities in your
                        basket.
                      </p>
                    )}
                    <button
                      id="checkout"
                      className="primary"
                      disabled={
                        !total ||
                        selected.length > 50 ||
                        missing.length > 0 ||
                        busy ||
                        unavailable ||
                        Boolean(customer && coupon && !pct)
                      }
                    >
                      {customer
                        ? "Order • Pay on delivery"
                        : "Submit bill · F9"}
                      <ArrowRight />
                    </button>
                  </form>
                </article>
              </div>
            )}
            {page === "Inventory" && (
              <>
                <div className="row">
                  {finder}
                  <button
                    aria-pressed={low}
                    className={low ? "active" : ""}
                    onClick={() => flag(!low)}
                  >
                    Low stock
                  </button>
                  <select
                    aria-label="Inventory status"
                    value={stockFilter}
                    onChange={(e) => filterStock(e.target.value)}
                  >
                    <option value="">All stock states</option>
                    <option value="empty">Out of stock</option>
                    <option value="expired">Expired</option>
                    <option value="due">Expires within 72 hours</option>
                  </select>
                  <select
                    aria-label="Sort inventory"
                    value={stockSort}
                    onChange={(e) => setStockSort(e.target.value)}
                  >
                    <option value="">Default order</option>
                    <option value="qty">Lowest quantity</option>
                    <option value="expiry">Earliest expiry</option>
                  </select>
                  <button
                    disabled={!matching.length}
                    onClick={() =>
                      save(
                        matching.map((p) => ({
                          store: branch,
                          sku: p.sku,
                          name: p.name,
                          category: p.category,
                          countedUnits: "",
                          notes: "",
                        })),
                      )
                    }
                  >
                    Export count sheet
                  </button>
                  <button
                    disabled={!matching.length}
                    onClick={() => save(matching)}
                  >
                    Export CSV
                  </button>
                </div>
                <article>
                  <details>
                    <summary>Purchase orders</summary>
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        const f = form(e);
                        post("purchases", { ...f, qty: +f.qty });
                      }}
                    >
                      <select
                        name="supplier"
                        required
                        aria-label="Purchase supplier"
                        defaultValue=""
                      >
                        <option disabled value="">
                          Choose supplier
                        </option>
                        {events
                          .filter((e) => e.kind === "Supplier")
                          .map((s) => (
                            <option key={s.id}>{s.label}</option>
                          ))}
                      </select>
                      <select
                        name="sku"
                        required
                        aria-label="Purchase product"
                        defaultValue=""
                      >
                        <option disabled value="">
                          Choose product
                        </option>
                        {products.map((p) => (
                          <option key={p.sku} value={p.sku}>
                            {p.name} · {p.sku} · {p.qty} in stock
                          </option>
                        ))}
                      </select>
                      <input
                        name="qty"
                        type="number"
                        required
                        min="1"
                        placeholder="Units"
                      />
                      <button disabled={busy}>Create order</button>
                    </form>
                    {events
                      .filter((e) => e.kind === "Purchase")
                      .map((e) => {
                        let o: { supplier: string; sku: string };
                        try {
                          o = JSON.parse(e.label);
                          if (
                            typeof o?.supplier !== "string" ||
                            typeof o?.sku !== "string"
                          )
                            throw Error();
                        } catch {
                          return (
                            <p key={e.id} role="alert">
                              Purchase {e.id} has invalid details. Check the
                              ledger before receiving stock.
                            </p>
                          );
                        }
                        return (
                          <section key={e.id}>
                            {o.supplier} · {o.sku} × {e.amount}
                            <button
                              disabled={busy}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Receive " +
                                      e.amount +
                                      " units of " +
                                      o.sku +
                                      " from " +
                                      o.supplier +
                                      "?",
                                  )
                                )
                                  post("purchases", { receive: e.id });
                              }}
                            >
                              Receive
                            </button>
                          </section>
                        );
                      })}
                  </details>
                  <Import
                    submit={(row) =>
                      request(api("stock"), row).finally(() => load(branch))
                    }
                  />
                  <details>
                    <summary>Add product</summary>
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        const f = form(e);
                        post("stock", {
                          ...f,
                          qty: +f.qty,
                          price: Math.round(+f.price * 100),
                          cost: Math.round(+f.cost * 100),
                          tax: +f.tax,
                          expiry: f.expiry || undefined,
                        });
                      }}
                    >
                      {[
                        "sku",
                        "name",
                        "category",
                        "qty",
                        "price",
                        "cost",
                        "tax",
                        "expiry",
                      ].map((k, i) => (
                        <label key={k}>
                          {k}
                          {i === 4 || i === 5 ? " ₹" : ""}
                          <input
                            name={k}
                            required={i < 7}
                            type={i < 3 ? "text" : i === 7 ? "date" : "number"}
                            maxLength={i < 3 ? [32, 100, 40][i] : undefined}
                            pattern={i < 3 ? ".*\\S.*" : undefined}
                            min={
                              i >= 3 && i <= 6
                                ? i === 4
                                  ? 0.01
                                  : 0
                                : undefined
                            }
                            max={
                              i === 3
                                ? 10000
                                : i === 6
                                  ? 100
                                  : i === 4 || i === 5
                                    ? 100000
                                    : undefined
                            }
                            step={i === 4 || i === 5 ? 0.01 : 1}
                          />
                        </label>
                      ))}
                      <button className="primary">Save product</button>
                    </form>
                  </details>
                  <p role="status">
                    {matching.length} SKUs ·{" "}
                    {matching.reduce((n, p) => n + p.qty, 0)} units
                    {" · "}Listed value{" "}
                    {money(matching.reduce((n, p) => n + p.price * p.qty, 0))}
                  </p>
                  {matching.slice(0, limit).map((p) => (
                    <details key={JSON.stringify([branch, p.sku, p.price])}>
                      <summary>
                        {p.icon} {p.name} · {money(p.price)}{" "}
                        <b className={p.qty < 10 ? "urgent" : ""}>
                          {p.qty} units
                        </b>
                      </summary>
                      <p>
                        {p.sku} · Expiry {p.expiry?.slice(0, 10) || "—"}
                      </p>
                      <form
                        className="inline"
                        onSubmit={(e) => {
                          const f = form(e);
                          if (
                            !f.target &&
                            +f.qty === 0 &&
                            Math.round(+f.price * 100) === p.price
                          )
                            return say(
                              "Change the quantity or price before applying.",
                            );
                          if (f.target && (+f.qty <= 0 || +f.qty > p.qty))
                            return say(
                              "Enter a positive transfer within available stock.",
                            );
                          if (!f.target && +f.qty < -p.qty)
                            return say(
                              "This adjustment would leave negative stock.",
                            );
                          if (f.target) {
                            const destination = destinations.find(
                              (store) => store.id === Number(f.target),
                            );
                            if (!destination)
                              return say("Select a valid destination.");
                            if (
                              !confirm(
                                "Send " +
                                  f.qty +
                                  " units of " +
                                  p.name +
                                  " to " +
                                  destination.name +
                                  "? " +
                                  (p.qty - Number(f.qty)) +
                                  " units will remain.",
                              )
                            )
                              return;
                          }
                          post("stock", {
                            sku: p.sku,
                            qty: +f.qty,
                            target: +f.target || undefined,
                            price: Math.round(+f.price * 100),
                          });
                        }}
                      >
                        <label>
                          Change (+/−)
                          <input
                            type="number"
                            name="qty"
                            min={Math.max(-10000, -p.qty)}
                            max={10000}
                            required
                            defaultValue="0"
                          />
                        </label>
                        <label>
                          Price ₹
                          <input
                            type="number"
                            name="price"
                            required
                            min="0.01"
                            step=".01"
                            max={100000}
                            defaultValue={p.price / 100}
                          />
                        </label>
                        <select
                          name="target"
                          aria-label={"Stock destination for " + p.name}
                        >
                          <option value="">Adjust here</option>
                          {destinations.map((s: Row) => (
                            <option key={s.id} value={s.id}>
                              Send to {s.name}
                            </option>
                          ))}
                        </select>
                        <button className="primary">Apply</button>
                      </form>
                    </details>
                  ))}
                  {matching.length > limit && (
                    <button onClick={() => more((n) => n + 40)}>
                      Show more stock · {matching.length - limit} remaining
                    </button>
                  )}
                </article>
              </>
            )}
            {["Orders", "Delivery"].includes(page) && (
              <article>
                <section>
                  <h3>Recent orders</h3>
                  <select
                    aria-label="Order sequence"
                    value={queueSort}
                    onChange={(e) => {
                      sortQueue(e.target.value);
                      setOrderLimit(25);
                    }}
                  >
                    <option value="">Default order</option>
                    <option value="old">Oldest first</option>
                    <option value="value">Highest value first</option>
                  </select>
                  {(query || method || pending || state) && (
                    <button
                      onClick={() => {
                        findOrder("");
                        setMethod("");
                        setPending(false);
                        chooseState("");
                      }}
                    >
                      Clear order filters
                    </button>
                  )}
                  {!rider && (
                    <button
                      aria-pressed={pending}
                      onClick={() => {
                        setPending(!pending);
                        chooseState("");
                      }}
                    >
                      Awaiting reply · {unanswered.length}
                    </button>
                  )}
                  <select
                    aria-label="Filter by payment"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    <option value="">All payments</option>
                    {[
                      ...new Set([...methods, ...(method ? [method] : [])]),
                    ].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                  <span role="status">
                    {visibleOrders.length} orders · Face value including
                    cancellations{" "}
                    {money(
                      visibleOrders.reduce(
                        (sum, order) => sum + order.total,
                        0,
                      ),
                    )}
                  </span>
                  <input
                    type="search"
                    placeholder={
                      rider
                        ? "Address, receipt, payment, product or SKU"
                        : "Receipt, payment, product or SKU"
                    }
                    aria-label="Find order"
                    value={query}
                    onChange={(e) => findOrder(e.target.value)}
                  />
                  <button
                    disabled={!visibleOrders.length}
                    onClick={() =>
                      save(
                        visibleOrders.map(
                          ({ id, created, status, total, payment }) => ({
                            id,
                            created,
                            status,
                            totalPaise: total,
                            payment,
                          }),
                        ),
                      )
                    }
                  >
                    Export CSV
                  </button>
                </section>
                <div className="chips">
                  {["", ...new Set(orders.map((o) => o.status))].map((k) => (
                    <button
                      key={k}
                      aria-pressed={state === k}
                      className={state === k ? "active" : ""}
                      onClick={() => chooseState(k)}
                    >
                      {k || "All"} ·{" "}
                      {k ? (statusCounts.get(k) ?? 0) : searchedOrders.length}
                    </button>
                  ))}
                </div>
                {!visibleOrders.length && (
                  <p role="status">
                    No matching orders. {state && "Selected status · " + state}
                  </p>
                )}
                {!rider && visibleOrders.length > 0 && (
                  <button
                    onClick={() =>
                      save(
                        visibleOrders.flatMap((o) =>
                          o.lines.map((l: Row) => ({
                            receipt: o.id,
                            status: o.status,
                            sku: l.sku,
                            name: l.name,
                            qty: l.qty,
                            unitPricePaise: l.price,
                            beforeDiscountPaise: l.price * l.qty,
                          })),
                        ),
                      )
                    }
                  >
                    Export order lines
                  </button>
                )}
                {visibleOrders.slice(0, orderLimit).map((s) => {
                  const step = (status: string) => (
                    <button
                      key={status}
                      disabled={busy}
                      onClick={() => {
                        if (
                          status === "Cancelled" &&
                          !confirm("Cancel order #" + s.id.slice(-9) + "?")
                        )
                          return;
                        if (
                          status === "Refunded" &&
                          !confirm(
                            "Refund " +
                              money(s.total) +
                              " for order #" +
                              s.id.slice(-9) +
                              "?",
                          )
                        )
                          return;
                        const otp =
                          status === "Delivered"
                            ? prompt("Enter customer OTP")?.trim()
                            : undefined;
                        if (status === "Delivered" && !otp) return;
                        post("status", { id: s.id, status, otp });
                      }}
                    >
                      {status === "On route"
                        ? "Accept pickup"
                        : status === "Refunded"
                          ? "Refund"
                          : status}
                    </button>
                  );
                  return (
                    <details key={s.id}>
                      <summary>
                        #{s.id.slice(-9)} · {storeTime(s.created)} ·{" "}
                        {money(s.total)} <b>{s.status}</b>
                      </summary>
                      {s.status === "Reserved" && s.actor === data.id && (
                        <div className="row">
                          <button
                            onClick={async () => {
                              if (navigator.onLine) {
                                await post("status", {
                                  id: s.id,
                                  status: "Paid",
                                });
                                return;
                              }
                              try {
                                await storeValue(
                                  "paid:" + branch + ":" + data.id + ":" + s.id,
                                  true,
                                );
                              } catch {
                                say(
                                  "Payment was not queued. Reconnect and check the order before retrying.",
                                );
                                return;
                              }
                              say(
                                "Payment queued. Reconnect this device to sync.",
                              );
                            }}
                          >
                            Record payment
                          </button>
                          {step("Cancelled")}
                        </div>
                      )}
                      {s.location && (
                        <a
                          href={
                            "https://www.openstreetmap.org/?mlat=" +
                            s.location.split(",")[0] +
                            "&mlon=" +
                            s.location.split(",")[1]
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          Last shared position
                        </a>
                      )}
                      {rider && s.status === "On route" && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (!navigator.geolocation)
                              return say(
                                "Location sharing is unavailable on this device.",
                              );
                            navigator.geolocation.getCurrentPosition(
                              (p) =>
                                post("service", {
                                  id: s.id,
                                  location: [
                                    p.coords.latitude,
                                    p.coords.longitude,
                                  ],
                                }),
                              (error) =>
                                say(
                                  error.code === 1
                                    ? "Location permission denied. Allow location access to share."
                                    : error.code === 3
                                      ? "Location timed out. Try again."
                                      : "Location unavailable",
                                ),
                              { timeout: 15000 },
                            );
                          }}
                        >
                          Share current position
                        </button>
                      )}
                      {s.ticket && (
                        <p>
                          Support · {s.ticket} — {s.reply || "Awaiting reply"}
                        </p>
                      )}
                      {s.rating > 0 && (
                        <p>
                          {s.rating}/5 · {s.feedback}
                        </p>
                      )}
                      {(rider ||
                        s.status === "Placed" ||
                        s.status === "Packed") && (
                        <ul aria-label="Packing list">
                          {s.lines.map((line: Row, index: number) => (
                            <li key={index}>
                              {line.qty} × {line.name} · {line.sku}
                            </li>
                          ))}
                        </ul>
                      )}
                      {s.address && (
                        <p>
                          <MapPin />
                          {s.address}
                        </p>
                      )}
                      {s.otp && s.status === "On route" && (
                        <h3>Delivery OTP {s.otp}</h3>
                      )}
                      <div className="row">
                        <button onClick={() => print(s)}>
                          <ReceiptText />
                          Receipt
                        </button>
                        {customer && s.status === "Delivered" && (
                          <button
                            onClick={() => {
                              const raw = prompt("Rate your order from 1 to 5");
                              if (raw === null) return;
                              const rating = Number(raw);
                              if (
                                !Number.isInteger(rating) ||
                                rating < 1 ||
                                rating > 5
                              )
                                return say(
                                  "Choose a whole number from 1 to 5.",
                                );
                              const feedback = prompt("Review");
                              if (feedback !== null)
                                post("service", {
                                  id: s.id,
                                  rating,
                                  feedback: feedback.trim(),
                                });
                            }}
                          >
                            Review
                          </button>
                        )}
                        {customer && (
                          <button
                            onClick={() => {
                              if (
                                s.ticket &&
                                !confirm(
                                  "Replace this support request and clear its previous reply?",
                                )
                              )
                                return;
                              const ticket = prompt(
                                "Describe your issue (up to 300 characters)",
                              )?.trim();
                              if (ticket && ticket.length > 300)
                                return say(
                                  "Keep the issue within 300 characters.",
                                );
                              if (ticket) post("service", { id: s.id, ticket });
                            }}
                          >
                            Support
                          </button>
                        )}
                        {s.ticket && !customer && !rider && (
                          <button
                            onClick={() => {
                              const reply = prompt(
                                "Reply to customer (up to 300 characters)",
                                s.reply || "",
                              )?.trim();
                              if (reply && reply.length > 300)
                                return say(
                                  "Keep the reply within 300 characters.",
                                );
                              if (reply) post("service", { id: s.id, reply });
                            }}
                          >
                            Reply
                          </button>
                        )}
                        {customer && (
                          <button
                            onClick={() => {
                              if (
                                selected.length &&
                                !confirm(
                                  "Replace your current basket with this order?",
                                )
                              )
                                return;
                              key.current = "";
                              fill(
                                Object.fromEntries(
                                  s.lines.map((l: Row) => [l.sku, l.qty]),
                                ),
                              );
                              show("Shop");
                            }}
                          >
                            Reorder
                          </button>
                        )}
                        {s.status === "Placed" && !rider && step("Cancelled")}
                        {!customer &&
                          !rider &&
                          s.status === "Placed" &&
                          step("Packed")}
                        {rider && s.status === "Packed" && step("On route")}
                        {rider && s.status === "On route" && step("Delivered")}
                        {manager &&
                          ["Paid", "Delivered"].includes(s.status) &&
                          step("Refunded")}
                      </div>
                    </details>
                  );
                })}
                {visibleOrders.length > orderLimit && (
                  <button onClick={() => setOrderLimit((n) => n + 25)}>
                    Show more orders · {visibleOrders.length - orderLimit}{" "}
                    remaining
                  </button>
                )}
              </article>
            )}
            {page === "Ledger" && (
              <>
                <article>
                  <h3>Digital khata</h3>
                  <p>
                    Loaded balances · Due{" "}
                    {money(
                      Object.values(balances).reduce(
                        (n, v) => n + Math.max(v, 0),
                        0,
                      ),
                    )}{" "}
                    · Overpaid{" "}
                    {money(
                      Object.values(balances).reduce(
                        (n, v) => n + Math.max(-v, 0),
                        0,
                      ),
                    )}
                  </p>
                  <button
                    disabled={!Object.values(balances).some(Boolean)}
                    onClick={() =>
                      save(
                        Object.entries(balances)
                          .filter(([, value]) => value !== 0)
                          .map(([account, balancePaise]) => ({
                            account,
                            balancePaise,
                          })),
                      )
                    }
                  >
                    Export non-zero balances
                  </button>
                  <form
                    className="inline"
                    onSubmit={(e) => {
                      const f = form(e);
                      f.label = f.label.trim();
                      if (!f.label)
                        return say("Enter an account or description");
                      const paise = Math.round(+f.amount * 100);
                      const due = Math.max(0, balances[f.label] ?? 0);
                      if (
                        f.kind === "Repayment" &&
                        paise > due &&
                        !confirm(
                          "Loaded balance for " +
                            f.label +
                            " is " +
                            money(due) +
                            ". Record " +
                            money(paise) +
                            " anyway?",
                        )
                      )
                        return;
                      post("ledger", {
                        ...f,
                        amount: paise,
                      });
                    }}
                  >
                    <datalist id="accounts">
                      {Object.keys(balances).map((label) => (
                        <option key={label} value={label} />
                      ))}
                    </datalist>
                    <select name="kind" aria-label="Entry type">
                      {["Credit", "Repayment", "Expense", "Supplier"].map(
                        (k) => (
                          <option key={k}>{k}</option>
                        ),
                      )}
                    </select>
                    <input
                      name="label"
                      list="accounts"
                      aria-label="Account or description"
                      required
                      placeholder="Account or description"
                    />
                    <input
                      type="number"
                      name="amount"
                      required
                      min="0"
                      step=".01"
                      placeholder="Amount ₹"
                    />
                    <button className="primary">Record</button>
                  </form>
                  <input
                    type="search"
                    placeholder="Find account"
                    aria-label="Find khata account"
                    value={accountQuery}
                    onChange={(e) => findAccount(e.target.value)}
                  />
                  {Object.entries(balances)
                    .filter(([name]) =>
                      name
                        .toLowerCase()
                        .includes(accountQuery.trim().toLowerCase()),
                    )
                    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
                    .map(([name, value]) => (
                      <section key={name}>
                        {name}
                        <strong>{money(value)}</strong>
                      </section>
                    ))}
                </article>
                <article>
                  <section>
                    <h3>Activity</h3>
                    <select
                      aria-label="Filter activity by type"
                      value={kindFilter}
                      onChange={(e) => setKindFilter(e.target.value)}
                    >
                      <option value="">All entry types</option>
                      {[...new Set<string>(events.map((e) => e.kind))]
                        .sort()
                        .map((kind) => (
                          <option key={kind}>{kind}</option>
                        ))}
                    </select>
                    <input
                      type="search"
                      aria-label="Search ledger activity"
                      placeholder="Actor, type or description"
                      value={activityQuery}
                      onChange={(e) => searchActivity(e.target.value)}
                    />
                    <button
                      disabled={!activity.length}
                      onClick={() => save(activity)}
                    >
                      Export CSV
                    </button>
                  </section>
                  {!activity.length && (
                    <p role="status">No matching activity.</p>
                  )}
                  {activity.map((e) => (
                    <section key={e.id}>
                      <div>
                        {e.kind} · {e.label}
                        <small>
                          {e.actor} · {storeTime(e.created)}
                        </small>
                      </div>
                      {/Stock|Transfer|Purchase|Received/.test(e.kind)
                        ? e.amount + " units"
                        : money(e.amount)}
                    </section>
                  ))}
                </article>
              </>
            )}
            {page === "Users" && (
              <article>
                <input
                  type="search"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                  aria-label="Search accounts"
                  placeholder="Username or role"
                />
                <select
                  aria-label="Account status"
                  value={accountState}
                  onChange={(e) => setAccountState(e.target.value)}
                >
                  <option value="">All accounts</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
                <select
                  value={roleFilter}
                  aria-label="Filter accounts by role"
                  onChange={(e) => setRoleFilter(e.target.value)}
                >
                  <option value="">All roles</option>
                  {[...new Set<string>(data.users.map((u: Row) => u.role))]
                    .sort()
                    .map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                </select>
                {data.users
                  .filter(
                    (u: Row) =>
                      (!roleFilter || u.role === roleFilter) &&
                      (!accountState ||
                        Boolean(u.active) === (accountState === "active")) &&
                      (u.id + " " + u.role)
                        .toLowerCase()
                        .includes(q.trim().toLowerCase()),
                  )
                  .map((u: Row) => (
                    <section key={u.id}>
                      {u.id} · {u.role}
                      <button
                        disabled={u.id === data.id}
                        onClick={() =>
                          confirm(
                            (u.active ? "Suspend " : "Reactivate ") +
                              u.id +
                              "?",
                          ) && post("users", { id: u.id, active: !u.active })
                        }
                      >
                        {u.active ? "Suspend" : "Activate"}
                      </button>
                    </section>
                  ))}
              </article>
            )}
            {page === "Settings" && (
              <article>
                <h3>Preferences</h3>
                <section>Dark mode{toggle}</section>
                <section>
                  Navigation language
                  <select
                    value={lang}
                    onChange={(e) => {
                      language(e.target.value);
                      try {
                        localStorage.language = e.target.value;
                      } catch {
                        say("Language changed for this session only.");
                      }
                    }}
                  >
                    {["English", "हिन्दी", "मराठी"].map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </section>
                <p>
                  Signed in as {data.id} · {role}
                </p>
              </article>
            )}
          </main>
        </div>
      )}
      {receipt && (
        <div className="overlay">
          <article
            id="invoice"
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key !== "Tab") return;
              const buttons = e.currentTarget.querySelectorAll("button");
              const first = buttons[0],
                last = buttons[buttons.length - 1];
              if (
                e.shiftKey &&
                (document.activeElement === first ||
                  document.activeElement === e.currentTarget)
              ) {
                e.preventDefault();
                last?.focus();
              } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first?.focus();
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Invoice"
          >
            <h2>KiranaOS • Invoice</h2>
            <strong>
              {data?.stores.find((s: Row) => s.id === receipt.branch)?.name}
            </strong>
            <code>{receipt.id}</code>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(receipt.id);
                  say("Receipt ID copied");
                } catch {
                  prompt("Copy receipt ID", receipt.id);
                }
              }}
            >
              Copy receipt ID
            </button>
            <p>
              {storeTime(receipt.created)} · {receipt.payment} ·{" "}
              {receipt.status}
            </p>
            {receipt.cash > 0 && (
              <p>
                Cash {money(receipt.cash)} · UPI{" "}
                {money(receipt.total - receipt.cash)}
              </p>
            )}
            {receipt.lines.map((l: Row, i: number) => (
              <section key={i}>
                <span>
                  {l.name} × {l.qty}
                  <small>
                    {money(l.price)} each · {l.tax}% tax included
                  </small>
                </span>
                <b>{money(l.qty * l.price)}</b>
              </section>
            ))}
            <section>
              Subtotal ·{" "}
              {receipt.lines.reduce((sum: number, l: Row) => sum + l.qty, 0)}{" "}
              units{" "}
              <strong>
                {money(
                  receipt.lines.reduce(
                    (sum: number, l: Row) => sum + l.price * l.qty,
                    0,
                  ),
                )}
              </strong>
            </section>
            <section>Discount {money(receipt.discount)}</section>
            <section>Included tax {money(receipt.tax)}</section>
            <section>
              Total <strong>{money(receipt.total)}</strong>
            </section>
            <div className="row">
              <button onClick={() => print(undefined)}>Close</button>
              <button
                className="primary"
                id="print"
                onClick={() => window.print()}
              >
                <Printer /> Print / Save PDF
              </button>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
function CashChange({ total }: { total: number }) {
  const [received, setReceived] = useState("");
  const delta = Math.round(Number(received) * 100) - total;
  return (
    <label>
      Cash received ₹ (optional)
      <input
        type="number"
        min={total / 100}
        step="0.01"
        value={received}
        onChange={(e) => setReceived(e.target.value)}
      />
      {received && (
        <small role="status">
          {delta < 0 ? "Short by " : "Change "}
          {money(Math.abs(delta))}
        </small>
      )}
    </label>
  );
}
function Overview({
  a,
  products,
  events,
}: {
  a: Row;
  products: Row[];
  events: Row[];
}) {
  const [span, range] = useState(30);
  const [horizon, plan] = useState(7);
  const [expanded, expand] = useState(false);
  const [metric, measure] = useState("sales");
  const chart = a.chart.slice(-span);
  const count = chart.reduce((n: number, r: Row) => n + r.orders, 0);
  const sales = chart.reduce(
    (n: number, r: Row) => n + Math.round(r.sales * 100),
    0,
  );
  const ranked: Row[] = [...a.comparison].sort(
    (x, y) => y.revenue - x.revenue || x.name.localeCompare(y.name),
  );
  const peak = Math.max(1, ranked[0]?.revenue ?? 0);
  const watch = products
    .filter(
      (p) =>
        p.qty > 0 && p.expiry && Date.parse(p.expiry) <= Date.now() + 259200000,
    )
    .sort((x, y) => Date.parse(x.expiry) - Date.parse(y.expiry));
  const idle = products
    .filter(
      (p) =>
        p.qty > 0 &&
        !a.units[p.name] &&
        (!p.expiry || Date.parse(p.expiry) > Date.now()),
    )
    .sort((x, y) => y.qty * y.cost - x.qty * x.cost);
  const restock = products
    .map(
      (p) =>
        ({
          ...p,
          need: Math.max(
            0,
            Math.ceil(((a.units[p.name] || 0) * horizon) / 30) -
              (p.expiry && Date.parse(p.expiry) <= Date.now() ? 0 : p.qty),
          ),
        }) as Row,
    )
    .filter((p) => p.need)
    .sort((a, b) => b.need - a.need);
  return (
    <>
      <div className="metrics">
        {[
          ["Sales today", money(chart.at(-1).sales * 100)],
          ["Expected today¹", money(a.expected)],
          ["Gross profit · 366d", money(a.margin)],
          ["Low stock", products.filter((p) => p.qty < 10).length],
        ].map(([k, v]) => (
          <article key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
            {k === "Sales today" && (
              <small>
                {a.growth == null
                  ? "No prior week"
                  : (a.growth > 0 ? "+" : "") +
                    a.growth +
                    "% · 7 days vs prior 7"}
              </small>
            )}
            {k === "Gross profit · 366d" && (
              <small>
                Avg bill {money(a.average)} · Median {money(a.medianBillPaise)}
              </small>
            )}
            {k === "Expected today¹" && (
              <small>
                {a.expected == null
                  ? "Needs 21 completed days"
                  : "Based on completed days"}
              </small>
            )}
            {k === "Low stock" && <small>Below 10 units</small>}
          </article>
        ))}
      </div>
      <div className="pair">
        <article>
          <section>
            <div className="row">
              {["sales", "orders"].map((m) => (
                <button
                  key={m}
                  aria-pressed={metric === m}
                  className={metric === m ? "active" : ""}
                  onClick={() => measure(m)}
                >
                  {m === "sales" ? "Revenue · ₹" : "Orders"}
                </button>
              ))}
            </div>
            <select
              aria-label="Chart period"
              value={span}
              onChange={(e) => range(+e.target.value)}
            >
              <option value="7">7 days</option>
              <option value="30">30 days</option>
            </select>
          </section>
          <section>
            <strong>
              {metric === "sales" ? money(sales) : count} · last {span} days
            </strong>
            <small>
              Average bill ·{" "}
              {count ? money(Math.round(sales / count)) : "No orders"}
            </small>
            <button onClick={() => save(chart)}>Export trend</button>
          </section>
          <ResponsiveContainer width="100%" height={230}>
            <AreaChart data={chart}>
              <defs>
                <linearGradient id="sales-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.55} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="day"
                tickFormatter={(d) => d.slice(5)}
                tick={{ fontSize: 11 }}
              />
              <Tooltip />
              <Area
                type="monotone"
                dataKey={metric}
                name={metric === "sales" ? "Sales (₹)" : "Orders"}
                fill="url(#sales-fill)"
                stroke="#059669"
                strokeWidth={3}
              />
            </AreaChart>
          </ResponsiveContainer>
          <details>
            <summary>Daily breakdown</summary>
            {chart.map((r: Row) => (
              <section key={r.day}>
                {r.day}
                <span>{r.orders} orders</span>
                <b>{money(r.sales * 100)}</b>
              </section>
            ))}
          </details>
          <small>
            ¹ Random forest · 7-day backtest mean absolute error {money(a.mae)}{" "}
            · Same weekday last week {money(a.baseline)}
          </small>
        </article>
        <article>
          <h3>Branch sales · all time</h3>
          {ranked.map((b: Row) => (
            <div key={b.name}>
              <section>
                {b.name}
                <b>{money(b.revenue)}</b>
              </section>
              <progress
                aria-label={b.name}
                style={{ width: "100%", height: 7, accentColor: "#059669" }}
                max={peak}
                value={b.revenue}
              />
            </div>
          ))}
          <h3>Channel · 366d</h3>
          {a.busiestDay && (
            <section>
              Peak day · {a.busiestDay.day}
              <b>{a.busiestDay.orders} orders</b>
            </section>
          )}
          {!Object.keys(a.channels).length && (
            <p>No completed payments in this period.</p>
          )}
          {Object.keys(a.channels)
            .sort((x, y) => a.channels[y] - a.channels[x] || x.localeCompare(y))
            .map((k) => (
              <section key={k}>
                {k}
                <b>{money(a.channels[k])}</b>
              </section>
            ))}
        </article>
      </div>
      <div className="pair">
        <article>
          <section>
            <h3>Replenish for</h3>
            <select
              aria-label="Stock horizon"
              value={horizon}
              onChange={(e) => plan(+e.target.value)}
            >
              {[3, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
          </section>
          <small>Based on the past 30 days</small>
          {restock.length > 0 && (
            <section>
              Estimated purchase cost
              <b>
                {money(restock.reduce((sum, p) => sum + p.cost * p.need, 0))}
              </b>
            </section>
          )}
          {restock.length > 0 && (
            <button
              onClick={() =>
                save(
                  restock.map(({ name, sku, qty, need, cost }) => ({
                    horizonDays: horizon,
                    estimatedCostPaise: cost * need,
                    name,
                    sku,
                    qty,
                    need,
                  })),
                )
              }
            >
              Export reorder list
            </button>
          )}
          {!restock.length && <p>Current stock covers expected demand.</p>}
          {restock.length > 8 && (
            <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded
                ? "Show top 8"
                : "Show all " + restock.length + " items"}
            </button>
          )}
          {restock.slice(0, expanded ? restock.length : 8).map((p) => (
            <section key={p.sku}>
              {p.name}
              <b>+{p.need}</b>
            </section>
          ))}
          <h3>Expiry watch · 72 hours</h3>
          {watch.length ? (
            <>
              <p>
                {watch.reduce((n, p) => n + p.qty, 0)} units · Purchase cost{" "}
                {money(watch.reduce((n, p) => n + p.qty * p.cost, 0))}
              </p>
              <button
                onClick={() =>
                  save(
                    watch.map(({ sku, name, qty, expiry, cost }) => ({
                      sku,
                      name,
                      qty,
                      expiry,
                      costPaise: qty * cost,
                    })),
                  )
                }
              >
                Export expiry list
              </button>
            </>
          ) : (
            <p>No expired stock or upcoming expiries within 72 hours.</p>
          )}
          {watch.map((p) => (
            <section key={p.sku}>
              {p.name}
              <b>
                {Date.parse(p.expiry) <= Date.now() ? "Expired · " : "Due · "}
                {p.expiry.slice(0, 10)}
              </b>
            </section>
          ))}
        </article>
        <article>
          <details>
            <summary>No recorded sales · 30 days ({idle.length})</summary>
            <p>
              Unexpired stock by purchase value. Matches sales by product name.
            </p>
            {idle.map((p) => (
              <section key={p.sku}>
                {p.name} · {p.sku} × {p.qty}
                <b>{money(p.qty * p.cost)}</b>
              </section>
            ))}
          </details>
          <h3>Top products · 30 days</h3>
          {a.leaders.map(([name, n]: any) => (
            <section key={name}>
              {name}
              <b>{n} units</b>
            </section>
          ))}
          <h3>Frequently bought together</h3>
          {a.pairs.map(([pair, n]: any) => (
            <section key={pair.join()}>
              {pair.join(" + ")}
              <b>{n}×</b>
            </section>
          ))}
          <h3>Customer segments</h3>
          <p>
            Average spend per group ·{" "}
            {a.segments.join(" / ₹") || "Insufficient data"} INR
          </p>
          <h3>Unusual sales dates</h3>
          <p>{a.anomalies.slice(-4).join(", ") || "None flagged"}</p>
        </article>
      </div>
    </>
  );
}

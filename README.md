<p align="center">
  <img src="docs/media/kirana.svg" width="100%" alt="KiranaOS — One shelf. Two ways to sell. Five items minus two counter sales and one online order leaves two available." />
</p>

<p align="center">
  <a href="https://github.com/samihan45/KiranaOS/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/samihan45/KiranaOS/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-121d1b?logo=nextdotjs" />
  <img alt="NestJS 11" src="https://img.shields.io/badge/NestJS-11-c8274c?logo=nestjs" />
  <img alt="PostgreSQL 16" src="https://img.shields.io/badge/PostgreSQL-16-346791?logo=postgresql&amp;logoColor=white" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-analytics-04785e?logo=fastapi&amp;logoColor=white" />
  <img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-1866ab?logo=docker&amp;logoColor=white" />
</p>

<p align="center">
  <a href="#quick-start"><b>Run locally</b></a> &nbsp; · &nbsp;
  <a href="docs/DEMO.md"><b>Five-minute demo</b></a> &nbsp; · &nbsp;
  <a href="#product-tour"><b>Screenshots</b></a> &nbsp; · &nbsp;
  <a href="ARCHITECTURE.md"><b>Architecture</b></a> &nbsp; · &nbsp;
  <a href="#api"><b>API</b></a>
</p>

## KiranaOS

A cashier scans the last carton of milk just as a shopper taps **Order**. Who gets it?

KiranaOS lets the first transaction that successfully commits take the carton. The other checkout receives a stock conflict and keeps its basket for review. Both screens refresh from the same PostgreSQL inventory. That single rule connects a neighbourhood grocery shop’s counter, online storefront and delivery desk.

| Branches | Products per store | Historical sales | Demo roles |
| :---: | :---: | :---: | :---: |
| **5** | **500** | **3,650** | **6** |

*The included Pune-area stores, products and sales history are synthetic. This capstone runs locally and records payment methods without processing money.*

## Product tour

### 01 &nbsp; Merchant overview

Compare revenue across branches, switch to order counts, inspect daily figures and plan replenishment for the next 3, 7, 14 or 30 days.

[![KiranaOS merchant dashboard showing branch comparisons, revenue trends, forecast error and stock alerts](docs/media/owner.png)](docs/media/owner.png)

<table>
<tr><th width="50%">02 &nbsp; Customer storefront</th><th width="50%">03 &nbsp; Counter billing</th></tr>
<tr>
<td valign="top"><a href="docs/media/customer.png"><img src="docs/media/customer.png" alt="Akurdi storefront with grocery products and a three-item basket" /></a><br/>Find a nearby store, filter available products, apply a coupon and follow delivery through pickup and handoff.</td>
<td valign="top"><a href="docs/media/cashier.png"><img src="docs/media/cashier.png" alt="Dark-mode checkout with barcode search and a three-item bill" /></a><br/>Scan a barcode, hold a bill, split cash and UPI, then print a receipt. Customer orders share the same stock.</td>
</tr>
</table>

### How an order moves

```mermaid
flowchart TD
  A[Checkout] --> B{All items available?}
  B -->|No| C[Roll back the basket]
  B -->|Yes| D[Deduct stock and save receipt]
  D --> E[Counter payment]
  D --> F[Customer order]
  F --> G[Store packs order]
  G --> H[Rider accepts pickup]
  H --> I[Buyer confirms with OTP]
  E --> J[Sales analytics]
  I --> J
```

## Quick start

Install Docker Desktop or Docker Engine with Compose v2. No external API keys are needed for the demo.

```sh
git clone https://github.com/samihan45/KiranaOS.git
cd KiranaOS
docker compose up --build
```

Open [localhost:3000](http://localhost:3000) when the web service is ready. Use **localhost** consistently for the browser origin. The first launch downloads dependencies, runs migrations and seeds an empty database. The API health check is at [localhost:4000/api/health](http://localhost:4000/api/health). Run `docker compose down` to stop and preserve the volume.

### Choose your workspace

**Start with the [guided demo](docs/DEMO.md)** to follow a ₹100 product from inventory to a discounted ₹90 delivery.

Use separate browser tabs for each role. Session tokens live in session storage. Click a demo role or use its lowercase name and the shared local password `Kirana@2026`.

| Role | Walkthrough |
|---|---|
| customer | Select Akurdi, add two packs, apply LOCAL10 and order using a fictitious address. |
| cashier | Open Orders and mark the order Packed. Use Billing to scan an SKU and record a separate sale. |
| rider | Accept pickup, optionally share one position and enter the OTP shown to the customer. |
| manager | Check inventory, record a supplier in Ledger and receive a purchase order. |
| owner | Compare branch sales, review the 30-day trend and transfer stock. |
| admin | Inspect all five stores and suspend or reactivate demo accounts. |

Synthetic fixtures cover three organizations, five stores, 500 SKUs per store, 200 historical buyers, 15 additional riders, 25 supplier entries and 3,650 completed transactions over 365 days. Stock starts from an opening snapshot. Historical sales are independent training fixtures. All amounts, taxes, map coordinates and names are illustrative.

## Workspaces

- **Shop** offers category filters, saved products, recommendations, checkout, repeat orders, support and reviews. The nearest-store calculation runs on the device against approximate demo locations.
- **Billing** supports keyboard scanners, camera scan on compatible browsers, inclusive tax, discounts, cash, UPI, card and split cash/UPI records. F2 focuses search, F8 swaps the held basket, F9 submits and F10 prints an open receipt. Use the browser print dialog for PDF.
- **Offline collection** requires an existing reservation. Tick the reservation box before disconnecting. Leave Orders open, record the payment once and reconnect the same device. Pending IDs go into IndexedDB. Verify settlement in Orders. Do not cancel or collect from a second terminal while offline.
- **Inventory** supports adjustments, transfers, purchase receipts and Excel or simple unquoted CSV imports. Use the exact header `sku,name,category,qty,price,cost,tax` and up to 50 rows. Import adds quantities. If a row fails, only retry rows that have not been applied.
- **Ledger** records credit, repayments, expenses and suppliers. Identical names share a balance. Protect this demo from real customer data.
- **Overview** calculates sales, gross profit before operating expenses, channel mix, stock replenishment, co-purchases, forecast error and unusual dates. The forecast uses completed days and evaluates one-step predictions over the last seven. Synthetic accuracy does not establish business performance.

## Inside the build

| Layer | Implementation | Explore |
| --- | --- | --- |
| Web | Next.js, React, TypeScript, Recharts, IndexedDB | [Workspace](apps/web/app/page.tsx) · [Scanning and imports](apps/web/app/tools.tsx) |
| API | NestJS, Zod, JWT, Argon2 and Socket.IO | [Routes and roles](apps/api/main.ts) · [Checkout transaction](apps/api/trade.ts) |
| Storage | PostgreSQL, Prisma and versioned migrations | [Schema](prisma/schema.prisma) · [Fixtures](prisma/seed.ts) |
| Jobs | Redis and BullMQ | [Expiry checks](apps/api/jobs.ts) |
| Analytics | FastAPI and scikit-learn | [Models](apps/ml/main.py) · [Tests](apps/ml/test_main.py) |
| Delivery | Docker Compose and GitHub Actions | [Services](docker-compose.yml) · [CI](.github/workflows/ci.yml) |

### What the analytics answer

| Merchant question | Method |
| --- | --- |
| What revenue should I expect today? | A random forest uses completed days, recent sales and weekly lags. Its rolling one-step error is shown beside a same-weekday baseline. |
| How much should I reorder? | The selected stock horizon scales 30-day sales velocity. Available units reduce the suggested purchase. |
| Which products sell together? | Pair counts measure distinct products that share a basket. Prior purchases weight shopper suggestions. |
| Which days deserve a closer look? | Isolation Forest flags unusual daily totals. K-means groups online customers by order frequency and spend. |

Read the [transaction sequence, database relationships and evaluation method](ARCHITECTURE.md) for implementation details.

## API

All paths below use the prefix `/api`. Except health, register and login, send `Authorization: Bearer <token>` and optional `?branch=1`. The server checks branch access for every request. Write requests accept JSON. Monetary API fields use integer paise. Errors contain status and message.

| Verb | Path | Input or result |
|---|---|---|
| GET | /health | Database readiness and demo flag |
| POST | /register, /login | id and password → eight-hour token |
| GET | /workspace | Scoped products, stores and orders, role-specific events and users |
| POST | /sales | UUID id, items with sku and qty, payment, optional address, coupon, expected total, cash, discount and reserve |
| POST | /status | id, target status and optional delivery otp |
| POST | /service | Order id and ticket, reply, rating with feedback, or coordinates in location |
| POST | /stock | sku, signed qty, optional target store. New items require name, category and price |
| POST | /purchases | supplier, sku and qty to order or receive with the event ID |
| POST | /ledger | kind, label, amount |
| POST | /users | Account id and active flag, admin only |
| GET | /analytics | Authorized branch comparisons and model output |

Example counter sale after signing in as cashier

```json
{"id":"6ab1d110-005b-4e86-ad57-67c5548860a4","items":[{"sku":"8900000000000","qty":1}],"payment":"Cash"}
```

Use a new UUID per bill and reuse it only to retry that exact bill. The Python service exposes Swagger at /docs inside its network.

## Verification

Use a disposable test database. Integration tests create records.

```sh
docker compose exec -T api npm test
docker compose exec -T ml python - < apps/ml/test_main.py
npm ci && npx prisma generate && npm run lint
npx playwright install chromium && node tests/browser.cjs
```

For native development use Node 24, Python 3.12 and PostgreSQL. Copy .env.example to .env, point DATABASE_URL at your database, then run `npx prisma migrate deploy && npm run seed`. Install apps/ml/requirements.txt and run `python -m uvicorn main:app` from apps/ml. Run `npm run api` and `npm run build && npm start` in separate terminals. REDIS_HOST enables the hourly expiry job. With DEMO=true, leaving JWT_SECRET blank generates a fresh secret at startup. Outside demo mode supply at least 32 characters and use a fresh database. The browser API origin defaults to localhost port 4000.

## Pilot boundaries

This is a local capstone build. Payment methods record tender only. There is no gateway settlement or Razorpay integration. Location sharing is manual. Delivery routes, ETA prediction, rider payouts, partial refunds, loyalty points, credit limits, per-lot inventory, automated reservation release, complete translation and offline-first billing are outside this build. The manifest provides app metadata without offline cold start. The application uses custom CSS, category icons, React state and a compact relational schema. See [architecture](ARCHITECTURE.md) and [deployment cautions](SECURITY.md).

---

<p align="center"><b>KiranaOS</b> · A retail engineering capstone by <a href="https://github.com/samihan45">Samihan Acharya</a><br/><a href="CONTRIBUTING.md">Contributing</a> · <a href="SECURITY.md">Security</a> · <a href="docs/DEMO.md">Demo guide</a></p>

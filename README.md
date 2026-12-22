# KiranaOS

![Next.js](https://img.shields.io/badge/Next.js-15-171717)
![NestJS](https://img.shields.io/badge/NestJS-11-bc1546)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-326791)
![Status](https://img.shields.io/badge/status-local_demo-047857)

A grocery counter and a delivery storefront share one stock balance per branch. Try buying the last pack from two devices, following a delivery through three roles, or transferring stock between Akurdi and Nigdi.

## Quick start

Install Docker Desktop with Compose v2. From this directory run

```sh
docker compose up --build
```

Open [localhost:3000](http://localhost:3000) when the web service is ready. Use **localhost** consistently for the browser origin. The first launch downloads dependencies, runs migrations and seeds an empty database. The API health check is at [localhost:4000/api/health](http://localhost:4000/api/health). Run `docker compose down` to stop and preserve the volume.

### Try it in five minutes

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

For native development use Node 24, Python 3.12 and PostgreSQL. Copy .env.example to .env, point DATABASE_URL at your database, then run `npx prisma migrate deploy && npm run seed`. Install apps/ml/requirements.txt and run `python -m uvicorn main:app` from apps/ml. Run `npm run api` and `npm run build && npm start` in separate terminals. REDIS_HOST enables the hourly expiry job. JWT_SECRET defaults to a fresh random secret on each API restart. The browser API origin defaults to localhost port 4000.

## Pilot boundaries

This is a local capstone build. Payment methods record tender only. There is no gateway settlement or Razorpay integration. Location sharing is manual. Delivery routes, ETA prediction, rider payouts, partial refunds, loyalty points, credit limits, per-lot inventory, automated reservation release, complete translation and offline-first billing are outside this build. The manifest provides app metadata without offline cold start. The application uses custom CSS, category icons, React state and a compact relational schema. See [architecture](ARCHITECTURE.md) and [deployment cautions](SECURITY.md).

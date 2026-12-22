# KiranaOS architecture

## Runtime

```mermaid
flowchart TD
  Shop[Customer] --> Web[Next.js]
  Store[Merchant] --> Web
  Driver[Rider] --> Web
  Web -->|REST| API[NestJS]
  API -->|Invalidation| Web
  API --> Auth[JWT and role checks]
  Auth --> Trade[Trade and purchasing]
  Trade --> ORM[Prisma]
  ORM --> DB[(PostgreSQL)]
  API -->|Completed sales| ML[FastAPI]
  API --> Queue[BullMQ]
  Queue --> Redis[(Redis)]
  Queue --> Watch[Expiry worker]
  Watch --> ORM
```

The Next.js client renders the selected workspace. Server-side access checks read the current account before each operation. A customer may shop across stores but can see only their own orders. Owners see their organization, admins all stores and other employees their assigned branch. Riders see unclaimed packed orders without addresses plus their claimed deliveries. An OTP is visible to the buyer.

The API uses Zod to parse commands. Trade and purchasing services execute transactional commands with Prisma. Socket.IO broadcasts a generic change signal. Clients refetch authorized snapshots. For a larger installation, replace global invalidation with authenticated branch rooms, debounce reads, paginate queries and cache analytics.

## Database

```mermaid
erDiagram
    User ||--o{ Sale : places
    Store ||--o{ Sale : fulfills
    Store ||--o{ Stock : holds
    Store ||--o{ Event : records
    Store {
      int id PK
      int org
      string name
    }
    User {
      string id PK
      string password
      string role
      int org
      int branch
      boolean active
    }
    Stock {
      int id PK
      int branch FK
      string sku
      int price
      int cost
      int tax
      int qty
      datetime expiry
    }
    Sale {
      string id PK
      string actor FK
      int branch FK
      json lines
      int total
      int tax
      int discount
      string status
      string payment
      string rider
    }
    Event {
      int id PK
      int branch FK
      string actor
      string kind
      string label
      int amount
    }
```

The diagram shows key fields. The authoritative schema is [schema.prisma](prisma/schema.prisma). Store and user org values represent the tenant. A unique branch and SKU identify a price and quantity. Line snapshots preserve quantities, names, rates, cost and prices even when a listing changes. Events represent account entries, receipts, purchases, sales, expiry warnings and adjustments. Purchase event labels encode supplier and SKU. Event amounts mean units for stock movement and paise for money. An order doubles as its receipt. Historical demo transactions predate the opening stock snapshot.

## Stock and fulfilment

```mermaid
stateDiagram-v2
  [*] --> Placed: COD
  [*] --> Paid: POS
  [*] --> Reserved: Hold stock
  Reserved --> Paid: Collect
  Reserved --> Cancelled: Release
  Placed --> Cancelled: Release
  Placed --> Packed: Merchant
  Packed --> Transit: Rider accepts
  Transit --> Delivered: OTP
  Delivered --> Refunded: Manager
  Paid --> Refunded: Manager
```

Checkout sorts SKU keys, checks available quantity and expiry in conditional updates, reads prices and compares the expected total before committing. A failure rolls back the entire basket. The database also rejects negative stock. Each line's discount and included tax round to paise. Replaying an existing UUID from the original account and branch returns its ID. Simultaneous duplicate attempts may conflict. Transitions check both current state and actor and use a conditional write. Cancellation and full reversal restore stock in the same transaction. A received purchase changes state only once. Transfers require branches of the same organization.

## Analytics

The Python service aggregates paid or delivered sales by India calendar day, fills missing days with zero and excludes the incomplete day from training. A seeded random forest uses weekday position, prior daily revenue, last week's value and the trailing mean. It backtests the final seven complete days with observed lags, then refits on the full series. Fewer than 21 days produce no forecast. K-means clusters online customers by frequency and spend. Isolation Forest flags unusual totals for review. Pair counts measure basket co-occurrence. Product recommendations weight purchases that overlap the customer's history and exclude previously bought items. Replenishment rounds up seven days of average demand minus available stock.

## Failure modes

Analytics failures leave sales available. Redis enables scheduled expiry checks, while checkout independently checks expiry. Offline collection stores a reservation ID locally. Device loss or conflicting offline collection requires manual reconciliation. Operators must separately verify any payment before recording it. Full refunds assume goods return to sellable stock. Adjust damaged stock before resale.

## Concurrent checkout and retries

The API acquires a PostgreSQL transaction advisory lock derived from the sale UUID before checking for an existing receipt. A retry with the same owner, store, payment, cash component and SKU quantities returns the previous ID. A conflicting basket returns HTTP 409. Other request fields, including coupon and address, are not compared on replay. Generate a new ID when editing an order. Hash collisions can serialize independent sales without conflating their IDs.

```mermaid
sequenceDiagram
  participant POS as Counter
  participant DB as Stock in PostgreSQL
  participant Web as Shopper
  POS->>DB: Conditional decrement for one unit
  Web->>DB: Request the same last unit
  DB-->>POS: Commit sale and receipt
  DB-->>Web: No units left, rollback entire basket
  POS->>DB: Retry original transaction ID
  DB-->>POS: Return saved sale ID
```

The winner can be either channel. Expired products cannot enter a transfer. A shared SKU must have matching names across branches. As a conservative approximation for mixed batches, the destination inherits the earlier expiry date. Reconcile batch dates manually before a pilot.

## Reading the model results

The chart reports daily order count and revenue in rupees. Other monetary API values use integer paise. Weekly movement compares the latest seven calendar days including today with the preceding seven, leaving growth undefined when the earlier period is zero. The seasonal error benchmark predicts each validation day from the value seven days before. Compare both errors on the same seven completed dates. A lower mean absolute error is better on that sample. No model selection or accuracy claim is implied.

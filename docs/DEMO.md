# KiranaOS · A five-minute walkthrough

Use disposable demo data only. Open three tabs from the landing page before choosing accounts. Select **Akurdi Market** in each. Open **owner**, **customer** and **rider** in separate tabs. Each tab stores its own session.

## 1 · Put one product on the shelf

In the owner tab, choose **Inventory → Add product**. Supply a fresh SKU such as DEMO-001, name Campus coffee, category Drinks, quantity 1, price ₹100, cost ₹65 and tax 5. Leave expiry blank. Search for the SKU in **Billing**.

## 2 · Sell through a different channel

Search DEMO-001 as the customer. Add it, enter a fictional address, apply LOCAL10 and choose pay on delivery. The order should total ₹90 including ₹4.29 tax. Check the owner tab. The counter should show zero remaining. Availability updates after the server commits the order.

## 3 · Complete the handoff

| Account | Action | Expected result |
| --- | --- | --- |
| Owner | Open Orders, expand the new order and select Packed | The rider can see an available job |
| Rider | Accept pickup | Address becomes visible to the rider |
| Customer | Expand the active order | A six-digit delivery code appears |
| Rider | Select Delivered and enter the code | Order closes and the code disappears |
| Customer | Submit a review | Rating appears on the order |

## 4 · Explain the business impact

In Overview compare Revenue with Orders. Switch between seven and thirty days, open Daily breakdown and download the trend. Compare forecast error with the same-weekday benchmark. Switch the reorder horizon from three to fourteen days and export the purchasing list if it contains shortages.

## 5 · Demonstrate recovery

Use a separate new order for cancellation. Cancel before packing, then verify stock returned once. For a completed sale, the owner can record a full refund. A reversal assumes returned goods are sellable. This demo records payment methods without moving money.

## Examiner prompts

- What prevents double billing? A transaction lock on the request ID and a unique receipt key.
- What prevents overselling? Conditional stock updates and rollback of the complete basket.
- What happens offline? Only an already reserved bill can queue payment confirmation on the same device.
- What would a live rollout need? Provider verification, separate lots, tenant-specific event distribution and operational monitoring.

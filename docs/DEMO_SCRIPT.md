# SolarGrid Ledger — University Demo Script (5–8 Minutes)

1. **Dual-Portal Sign-In (`/login`, 30s):** Show the Resident Portal (amber) vs Admin Console (cyan) tabs, live topology card, `SC` demo credit balances, and role filters. Sign in as **Amina Rahman (Prosumer)**.
2. **Resident Dashboard (`/user/dashboard`, 45s):** Point out verified-only KPIs (`Generated`, `Consumed`, `Net Surplus`, `CO₂ Offset Est.`), drag the **Simulation**-labeled Solar Time slider to show illustrative flow changes across `online`/`degraded`/`offline` zones, and reset to `12:00`.
3. **Meter Reading Submission (45s):** Submit a new reading (note `step="0.001"` kWh and `step="0.01"` battery SoC %). It starts as `unverified` and does **not** alter verified surplus KPIs. Point out the confirmation dialog on deleting an unverified row.
4. **P2P Marketplace & Atomic Trade (`/user/marketplace`, 90s):**
   - Filter by zone, price, available kWh, and sort order (`price_asc`, `quantity_desc`, `expiry_soonest`).
   - Point out listing #8 showing **`expired`** (derived from `expiresAt`).
   - Edit an open listing owned by Amina (`PATCH /api/listings/:id`).
   - Click **Preview Trade** on Imran's listing to view the server quote (`SC`), current balance, projected balance, and remaining stock after purchase. Execute the trade (idempotency key preserved on retry).
5. **Personal Immutable Ledger (`/user/ledger`, 30s):** Show the settled `SC` entry with zero edit/delete controls and the updated personal summary KPIs.
6. **Resident Environmental Impact (`/user/impact`, 20s):** Show verified generation share and `0.45 kg CO₂ / kWh` estimate by zone.
7. **Switch to Admin Console (`/login` → Kamal Sarker, 30s):** Highlight the unified cyan Admin Console navigation and 4 grouped KPI panels on `/admin/overview` (*Grid Health*, *Energy*, *Marketplace*, *Audit*).
8. **Verify Meter Readings (`/admin/verifications`, 40s):** Filter by zone or participant, approve Amina's newly submitted reading, and note how verified surplus updates. Mention the confirmation dialog on `Reject / Delete`.
9. **Audit Ledger & Append-Only Reversal (`/admin/ledger`, 45s):** Filter by `P2P_TRADE` / `REVERSAL`, click **Reverse**, enter an audit reason, confirm, and show the new linked `REVERSAL` row while the original trade stays permanently intact.
10. **Zone & Account Controls (`/admin/directory`, 30s):** Filter participants and demonstrate confirmation before suspending/restoring an account (note: switching a suspended user in `/login` disables their card and blocks API requests with `403 ACCOUNT_INACTIVE`).
11. **Analytics & Live `groupBy` Charts (`/admin/analytics`, 45s):** Toggle `Daily` → `Weekly` → `Monthly` and filter by zone to demonstrate live SVG chart updates (*Generation vs Consumption*, *Trading Volume*, *Completed vs Reversed Trades*, *Zone Comparison*, and *Aliased Participant Ranking*).
12. **Database Architecture & Deferred MySQL 8.4 Tasks (45s):** Walk through the 5 normalized tables (`docs/ER_DIAGRAM.md`), immutability triggers, `sp_execute_trade`, and explain that live MySQL 8.4 execution & parity tasks are assigned separately to the database owner (see `README.md`).

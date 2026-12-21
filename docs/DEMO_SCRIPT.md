# SolarGrid Ledger — University Demo Script (5–8 Minutes)

1. **Problem & Microgrid Overview (30s):** Introduce SolarGrid Ledger as a rooftop solar microgrid simulation where households share surplus kWh within and across zones with an auditable ledger.
2. **Participants & Zones (30s):** Show the 3 microgrid zones (Riverside, Hillcrest, Lakeside) and 10 demo participants (prosumers, consumers, operator).
3. **Energy Dashboard (45s):** Open `/` and show verified generation, consumption, net energy, and zone filter updates driven by `/api/zones/summary` (subquery-first aggregation prevents fan-out).
4. **Meter-Reading Submission & Operator Verification (45s):** Submit a new reading on `/dashboard` as a prosumer (starts `unverified`, does not affect surplus). Switch to **Kamal Sarker (Operator)** in the global identity bar, click **Verify**, and watch verified surplus update live.
5. **P2P Marketplace & Derived Expiry (45s):** Open `/marketplace`, point out listing #8 showing **`Expired (query-derived)`** (`storedStatus: 'open'`, past `expires_at`), and test filtering by zone/status/price.
6. **Create an Energy Listing (45s):** Navigate to Create Listing as a prosumer, verify server-computed available capacity, and publish a listing. Note that operators are blocked with `OPERATOR_CANNOT_TRADE`.
7. **Execute a P2P Trade & Wallet Checks (60s):** Try buying as **Mitu Akter** (`2.40 SC` balance) to trigger `INSUFFICIENT_BALANCE`. Switch to **Selina Karim**, review the quote showing current and projected remaining wallet balance, and execute with an `Idempotency-Key`.
8. **Append-Only Energy Ledger & Operator Reversal (45s):** Open `/ledger` as **Kamal Sarker (Operator)**, click **Reverse Trade**, provide a reason, and show the new immutable `REVERSAL` row and refunded wallets (original row untouched).
9. **Analytics & Reporting (45s):** Open `/analytics`, show energy/trade/zone comparisons and privacy-preserving operator aliases.
10. **Five Core Database Tables (45s):** Walk through `microgrid_zones`, `participants`, `meter_readings`, `energy_listings`, and `energy_ledger` (RESTRICT FKs, CHECK constraints, UTC `DATETIME(3)`).
11. **Coursework SQL Pack (45s):** Highlight `03_coursework_queries.sql`, `01_views.sql`, `02_functions_and_procedures.sql`, and `05_coursework_privileges.sql`.
12. **Atomic Transactions & Rollback (45s):** Explain `SELECT ... FOR UPDATE`, sorted wallet lock order, `UNIQUE(buyer_id, idempotency_key)`, append-only triggers, and rollback guarantees in `mysqlTradeRepository.js` and `sp_execute_trade`.

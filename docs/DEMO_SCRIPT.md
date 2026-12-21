# SolarGrid Ledger — University Demo Script (5–8 Minutes)

1. **Problem & Microgrid Overview (30s):** Introduce SolarGrid Ledger as a rooftop solar microgrid simulation where households share surplus kWh within and across zones with an auditable ledger.
2. **Participants & Zones (30s):** Show the 3 microgrid zones (Riverside, Hillcrest, Lakeside) and 10 demo participants (prosumers, consumers, operator).
3. **Energy Dashboard (45s):** Open `/` and show verified generation, consumption, net energy, and zone filter updates driven by `/api/zones/summary` (subquery-first aggregation prevents fan-out).
4. **Meter-Reading History (30s):** Filter readings by zone, date, and verification status; point out derived net kWh.
5. **P2P Marketplace (45s):** Open `/marketplace`, filter by zone/status/price, and switch the demo participant selector (`X-Demo-Participant-Id`).
6. **Create an Energy Listing (45s):** Navigate to Create Listing as a prosumer, verify server-computed available capacity, and publish a listing.
7. **Execute a P2P Trade (60s):** Switch to a consumer, open another seller's listing, request a trade quote, and submit with an `Idempotency-Key`. Note server-computed `totalCredits`.
8. **Energy Ledger (45s):** Open `/ledger`, confirm the newly recorded immutable entry and updated buyer/seller summary.
9. **Analytics & Reporting (45s):** Open `/analytics`, show energy/trade/zone comparisons and privacy-preserving operator aliases.
10. **Five Core Database Tables (45s):** Walk through `microgrid_zones`, `participants`, `meter_readings`, `energy_listings`, and `energy_ledger` (RESTRICT FKs, CHECK constraints, UTC `DATETIME(3)`).
11. **Coursework SQL Pack (45s):** Highlight `03_coursework_queries.sql`, `01_views.sql`, `02_functions_and_procedures.sql`, and `05_coursework_privileges.sql`.
12. **Atomic Transactions & Rollback (45s):** Explain `SELECT ... FOR UPDATE`, sorted wallet lock order, `UNIQUE(buyer_id, idempotency_key)`, append-only triggers, and rollback guarantees in `mysqlTradeRepository.js` and `sp_execute_trade`.

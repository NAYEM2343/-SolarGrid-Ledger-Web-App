# Product — SolarGrid Ledger

<!-- impeccable:product-schema 1 -->

## Platform
web (dual-portal React 18 + Vite frontend over Express REST API; mock mode complete, MySQL 8.4 parity tracked for the database team)

## Core Concept
SolarGrid Ledger models **three electrically isolated local microgrids** in Bangladesh (`Mirpur (Dhaka)`, `Dhanmondi (Dhaka)`, and `Agrabad (Chattogram)` — fictional sample locations, not connected to BPDB/DESCO/DPDC/NESCO/BREB/SREDA). Cross-zone trading is **blocked on the backend** unless an explicit interconnection is enabled with capacity and line-loss rules.

## Users
- **Residents (`prosumer` & `consumer`):** Monitor local microgrid supply/demand energy balance (conserved `kWh` equation separated from `BDT` wallet), battery capacity/SoC, verified surplus minus all unexpired open listings, P2P listings restricted to their local microgrid, immutable energy ledger, wallet statement, trade disputes, and estimated CO₂ offset (`0.62 kg/kWh`, demo assumption).
- **Grid Operators (`operator`):** Monitor each microgrid separately plus interconnection boundaries, verify/delete unverified meter readings, manage zone statuses (`online` / `degraded` / `offline`), smart meters, maintenance logs, tariff plans (`৳4.63–৳17.35/kWh`), trade disputes, carbon certificates, participants (one-time access-code display on creation), append-only reversals, and Dhaka-time analytics.
- **CSE 384 Evaluators:** Inspect the 1-login + 10-domain-table contract, energy conservation, battery efficiency math, atomic integer-paisa trading, idempotency, immutability, and role-scoped HMAC Bearer auth.

## Active Routes
- `/login` — Dual-tab sign-in (`Resident Portal` / `Grid Operator`) with show/hide access code, rate limiting, and `DEMO_MODE`-gated Quick Demo Access.
- `/user/dashboard`, `/user/marketplace`, `/user/ledger`, `/user/disputes`, `/user/impact` — Resident Portal.
- `/admin/overview`, `/admin/verifications`, `/admin/operations`, `/admin/disputes`, `/admin/ledger`, `/admin/directory`, `/admin/analytics` — Operator Console.
- Legacy redirects: `/dashboard`, `/market`, `/marketplace`, `/ledger`, `/analytics`, `/analytics/reports`.

## Key Constraints
- **Authentication:** HMAC-SHA256 signed expiring Bearer tokens (`SESSION_SECRET`, default 8h TTL). `X-Demo-Participant-Id` is accepted **only** when `NODE_ENV=test`. `DEMO_MODE` defaults to `false`; production startup refuses missing/placeholder secrets.
- **Money & Time:** Bangladesh taka (`৳`, `en-IN` grouping, integer paisa, **demo money**). Timestamps stored in UTC ISO-8601, displayed and bucketed in `Asia/Dhaka` ("Dhaka time").
- **Simulation Assumptions:** `~1,200 kWh/kWp/yr` average solar target, `13.5 kWh` / `15–95%` SOC / `5 kW` / `η=0.95` battery defaults, `0.96` inverter efficiency, `0.94` summer temp derating, `0.62 kg CO₂/kWh` (historical seed cert preserves `0.45`), rolling 7-day Dhaka surplus window (Option A).
- **Database Boundary:** Group-owned `database/`, `docker-compose.yml`, `backend/src/config/db.js`, `backend/src/repositories/mysql/`, and `mysqlReportingSource.js` are untouched; pending items live in `docs/MYSQL_HANDOFF_GUIDE.md`.

# SolarGrid Ledger

**Rooftop Solar Microgrid & Peer-to-Peer Energy Ledger**

SolarGrid Ledger is a CSE 384 database-course web application that models rooftop solar energy generation and consumption across microgrid zones, enables peer-to-peer (P2P) energy listings and atomic credit-settled trades, and records completed and reversed settlements in an append-only energy ledger.

> **Current runtime mode:** `DATA_SOURCE=mock` in `backend/.env` runs out-of-the-box with deterministic fictional demo data. MySQL 8.4 repositories and SQL scripts also exist in the repository (`DATA_SOURCE=mysql`), maintained separately for database verification — **live MySQL 8.4 verification was not run in this environment**.

---

## Dual-Portal Application Architecture

### Entry — `/login`
- Passwordless course-demo sign-in (`POST /api/auth/login` by `{ email }` or `{ participantId }`) and account picker (`GET /api/auth/accounts`).
- **Not production authentication:** demo identity is transmitted via `X-Demo-Participant-Id`. Suspended accounts (`isActive === false`) are rejected with `403 ACCOUNT_INACTIVE` across login and protected API routes.
- Automatic role-based routing: `prosumer`/`consumer` → `/user/dashboard`; `operator` → `/admin/overview`.

### Resident User Portal (`/user/*` — Amber / Emerald Accent)
- **`/user/dashboard`:** Verified-only personal energy KPIs (computed across all verified readings, never truncated to the visible table page), illustrative **SIMULATION**-labeled Solar Time Simulator + interactive `Street` zone topology (distinct `online`, `degraded`, `offline` states), meter reading submission form (locked to self, `step="0.001"` kWh, `step="0.01"` battery SoC %), and paginated/filterable reading history with confirmation before deleting unverified rows.
- **`/user/marketplace`:** Energy listing cards emphasizing **available kWh**, full API-backed filtering (`q`, `zoneId`, `minPrice`, `maxPrice`, `minKwh`, `maxKwh`, status tabs) and sorting (6 backend sorts), pagination (`limit: 9`), prosumer listing creation (`step="0.001"`) with confirm modal, listing edit modal (`PATCH /api/listings/:id`), listing cancel modal, and slide-up **Atomic Trade Preview** drawer with server-quoted totals (`SC`), balance projections (when returned by backend), remaining stock after purchase, and **retry-safe `Idempotency-Key` preservation**.
- **`/user/ledger`:** Immutable personal transaction timeline/table (desktop table + mobile cards) showing direction (`Buy`/`Sell`), `SC` amounts, linked `REVERSAL` entries, and audit reasons with pagination. Zero edit/delete controls.
- **`/user/impact`:** Verified personal generation, estimated CO₂ offset (`0.45 kg / kWh`, clearly labeled as an estimate), neighborhood zone comparison bars, and 30-day trading snapshot.

### Admin / Grid Operator Console (`/admin/*` — Cyan Accent)
- **`/admin/overview`:** 4 grouped operational KPI panels (*Grid Health*, *Energy*, *Marketplace*, *Audit*), simulation-labeled `Street` visualization, and quick links.
- **`/admin/verifications`:** Unverified meter reading queue with participant search, zone filter, date sorting, pagination, `Approve & Verify`, and `ConfirmDialog`-protected `Reject / Delete`.
- **`/admin/ledger`:** System-wide append-only audit ledger table with `All` / `P2P_TRADE` / `REVERSAL` filters, pagination, and focused modal to post linked `REVERSAL` entries with required audit reason.
- **`/admin/directory`:** Microgrid zone status controls (`online`/`degraded`/`offline` with confirmation for degraded/offline) and participant directory with search, role/status/zone filters, and confirmed suspend/restore actions.
- **`/admin/analytics`:** Live calls to all 5 analytics endpoints (`/energy`, `/trades`, `/activity`, `/zones`, `/participants`) with functional `Daily` / `Weekly` / `Monthly` (`groupBy`), UTC date range, and zone filters driving responsive SVG charts (*Energy Generation vs Consumption*, *Trading Volume Over Time*, *Completed vs Reversed Trades*, *Zone Comparison*, and *Aliased Participant Contribution Ranking*).

*(Legacy single-portal paths `/dashboard`, `/market`, `/marketplace`, `/ledger`, `/analytics`, and `/analytics/reports` redirect cleanly to their dual-portal equivalents.)*

---

## Technology Stack

- **Frontend:** React 18, Vite 5, React Router 6, Motion (`motion/react` v12), IBM Plex Sans & IBM Plex Mono.
- **Backend:** Node.js + Express 4 (ES modules), `helmet`, `cors`, `morgan`, `dotenv`, `mysql2` (raw parameterized SQL; no ORM).
- **Database:** MySQL 8.4 (InnoDB, `utf8mb4`, UTC `DATETIME(3)`), Docker Compose (`docker-compose.yml`).
- **Testing:** Backend Vitest + Supertest (`npm test`, `npm run test:contract`), Node built-in test runner (`npm run test:analytics`); Frontend Vitest + React Testing Library (`npm test`).

Units: **`SC` (Solar Credits — fictional demo credits, not real currency)**, **`kWh`** (energy), **`kg CO₂`** (estimated offset at `0.45 kg / kWh`).

---

## Running Locally

Requires Node.js 18+.

```bash
# Backend (http://localhost:5000)
cd backend
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
npm install
npm run dev

# Frontend (http://localhost:5173)
cd frontend
cp .env.example .env      # VITE_API_BASE_URL=http://localhost:5000
npm install
npm run dev
```

Open `http://localhost:5173` (use `localhost`, not `127.0.0.1`, to match `CORS_ORIGIN`).

### Verification Commands
```bash
cd backend && npm test && npm run test:contract && npm run test:analytics
cd frontend && npm test && npm run build
```

For MySQL 8.4 setup via Docker Compose, see [docs/MYSQL_HANDOFF_GUIDE.md](docs/MYSQL_HANDOFF_GUIDE.md).

---

## API Overview

See [docs/API_CONTRACT.md](docs/API_CONTRACT.md) for the complete endpoint reference. Every endpoint returns the unified envelope:
- Success: `{ "success": true, "data": {}, "meta": {} }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }`

---

## Deferred Database Tasks — Assigned to Groupmate

The following MySQL/database files were intentionally left untouched in this application upgrade so database ownership stays isolated:

1. **Missing `microgrid_zones` `UPDATE` grant:** Add `GRANT UPDATE ON solargrid_ledger.microgrid_zones TO 'solargrid_app'` in `database/docker-init/00_init.sh` and `database/queries/05_coursework_privileges.sql` (currently causes `PATCH /api/zones/:id/status` to fail with MySQL error `1142` in MySQL mode).
2. **`REVOKE` statement correction:** In `database/queries/05_coursework_privileges.sql`, `REVOKE UPDATE, DELETE ON energy_ledger` fails with error `1147` if those privileges were never granted first.
3. **`fn_effective_listing_status` determinism:** Declared `DETERMINISTIC` despite calling `UTC_TIMESTAMP(3)`. Declare `NOT DETERMINISTIC` (or pass `p_now`).
4. **MySQL `listLedger()` summary parity:** In `mysqlTradeRepository.js`, exclude reversed `P2P_TRADE` rows from summary totals to match mock mode (`trade.service.js`).
5. **MySQL `quote()` response parity:** Return `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` from `mysqlTradeRepository.js` `quote()` to match mock mode.
6. **Active-account check in `sp_execute_trade`:** Validate `is_active = 1` for buyer and seller inside `sp_execute_trade` (defense in depth alongside `demoIdentity`).
7. **Live MySQL 8.4 contract testing:** Boot `docker compose up -d`, run `01_verify_schema_and_seed.sql`, `02_constraint_negative_tests.sql`, and `RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql npx vitest run tests/repositoryContract.test.js`.
8. **Live `DISTINCT`, `HAVING`, and `UNION` integration (optional coursework bonus):** Currently present in `database/queries/03_coursework_queries.sql` only; wire into Express endpoints if required by evaluators.
9. **Seed date freshness & verification:** Refresh `01_seed_demo_data.sql` timestamps before demos occurring after `2027-01-12` so default 30-day analytics and open listings remain populated.

---

## Academic Note

All participants, readings, listings, trades, Solar Credits (`SC`), and CO₂ offset estimates are fictional course-demonstration data. `X-Demo-Participant-Id` is demonstration identity only and not production authentication.

# SolarGrid Ledger — System Full Overview

> Audited directly from the local repository workspace (`c:\MAIN_DRIVE\B\solargrid-ledger`) on `2026-12-26`. Every file path, route, API endpoint, table, constraint, trigger, view, function, procedure, and parity gap documented below reflects only files currently present on disk.

---

## 1. Executive Summary & Tech Stack

**SolarGrid Ledger** (*Rooftop Solar Microgrid & Peer-to-Peer Energy Ledger*) is a CSE 384 database-course web application that models rooftop solar generation and consumption across microgrid zones, supports peer-to-peer (P2P) energy listings and atomic credit-settled trades, and records settlements and reversals in an append-only energy ledger.

- **Current Runtime Mode:** `backend/.env` is set to `DATA_SOURCE=mock` (deterministic in-memory repositories; no MySQL server required to run locally). `frontend/.env` sets `VITE_API_BASE_URL=http://localhost:5000`.
- **Active Local Ports:** Express API `http://localhost:5000`, Vite frontend `http://localhost:5173` (use `localhost`, not `127.0.0.1`, due to `CORS_ORIGIN`), Docker MySQL `3306`.
- **Standardized Units:**
  - Energy: `kWh` (`DECIMAL(10,3)` readings, `DECIMAL(12,3)` listings/ledger; integer milli-kWh math in JS).
  - Power Rating: `kW` (`DECIMAL(10,2)` zone capacity only).
  - Currency: **`SC`** (*Solar Credits* — fictional course-demonstration credits, `DECIMAL(14,2)` balances/totals, `DECIMAL(10,2)` unit price; integer cents in JS).
  - Environmental Estimate: `kg CO₂` calculated as `generated_kwh × 0.45` (explicitly labeled as an estimate).
  - Timestamps: UTC (`DATETIME(3)` in MySQL; ISO 8601 UTC strings in API).
- **Demo Identity Boundary:** Authentication uses the `X-Demo-Participant-Id` HTTP header (and passwordless login via `/api/auth/login`). This is **demonstration identity only, not production security**, though suspended accounts (`isActive === false`) are rejected centrally with `403 ACCOUNT_INACTIVE`.

### Technology Stack
| Layer | Technology & Key Packages | Scripts |
| :--- | :--- | :--- |
| **Frontend** ([frontend/package.json](frontend/package.json)) | React `^18.3.1`, React DOM `^18.3.1`, React Router `^6.28.0`, Vite `^5.4.11`, Motion (`motion/react`) `^12.0.0`, `IBM Plex Sans` + `IBM Plex Mono` | `dev`, `build`, `preview`, `test` (`vitest run`) |
| **Backend** ([backend/package.json](backend/package.json)) | Node.js ESM, Express `^4.21.1`, `cors ^2.8.5`, `dotenv ^16.4.7`, `helmet ^8.0.0`, `morgan ^1.10.0`, `mysql2 ^3.11.5` (**raw parameterized SQL, no ORM**) | `dev` (`node --watch`), `start`, `test`, `test:contract`, `test:analytics` |
| **Database** ([docker-compose.yml](docker-compose.yml)) | MySQL `8.4` (InnoDB, `utf8mb4`, `utf8mb4_0900_ai_ci`, UTC `+00:00`, `--restrict-fk-on-non-standard-key=ON`) | Initialized by `database/docker-init/00_init.sh` |
| **Testing** | Backend: Vitest `^2.1.8` + Supertest `^7.0.0` + `node --test`; Frontend: Vitest `^2.1.8` + `@testing-library/react ^16.1.0` + `jsdom ^25.0.1` | 13 backend Vitest files, 1 contract suite, 2 analytics Node test files, 10 frontend Vitest files |

### Current Repository Architecture
- **Frontend (`frontend/src/`):** 27 active source files reachable from `frontend/src/app/main.jsx` (legacy single-portal files have been removed) plus 12 test/setup files.
- **Backend (`backend/src/`):**
  - Core: `server.js`, `app.js`, `config/{env,db}.js`.
  - Middleware: `asyncHandler.js`, `demoIdentity.js`, `requireRole.js`, `errorHandler.js`.
  - Modules: `auth/`, `admin/`, `zones/`, `participants/`, `readings/`, `listings/`, `trades/`, `meters/`, `tariffs/`, `wallets/`, `maintenance/`, `disputes/`, `certificates/`, `analytics/reporting/`.
  - **10 Counted Domain Tables (11 total incl. `participants` login table) in `DATA_SOURCE=mock`:** See [docs/DATABASE_10_TABLE_CONTRACT.md](DATABASE_10_TABLE_CONTRACT.md) for the exact MySQL 8.4 handoff schema (`smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, `carbon_certificates` backed by `backend/src/repositories/mock/mockOperationsRepository.js`).
  - Virtual Smart-Meter Simulator: `backend/src/simulator/{telemetryModel,simulator.service,simulator.routes}.js` (pure solar/load/battery model + in-memory controller persisting strictly through `readingsService.createReading` as `unverified`; paused on boot, never auto-runs in `NODE_ENV=test`).
  - Repositories: `repositories/index.js` switches strictly on `DATA_SOURCE` (`mock` vs `mysql`, never silently falls back to mock on MySQL connection failure).
    - Mock: `mockEnergyRepository.js`, `mockMarketplaceRepository.js`, `mockTradeStore.js`, `seedData.js`, `seedListings.js`.
    - MySQL: `mysqlEnergyRepository.js`, `mysqlMarketplaceRepository.js`, `mysqlTradeRepository.js`.
  - Shared utilities: `constants.js`, `energy.js`, `errors.js`, `httpResponse.js`, `money.js`, `validation.js`.
- **Database (`database/`):** `docker-init/`, `tables/`, `seed/`, `programmable/`, `queries/`, `member_contributions/`.

---

## 2. Role-Scoped Portals & Frontend Routes

Routing is defined in [frontend/src/app/main.jsx](frontend/src/app/main.jsx), session state in [frontend/src/services/session.jsx](frontend/src/services/session.jsx) (`localStorage` keys `sg_session` and `sg_actor_id`), and role guards in [frontend/src/components/auth/ProtectedRoute.jsx](frontend/src/components/auth/ProtectedRoute.jsx).

### Route Map
| Route | Allowed Roles | Shell / Page File | Purpose & Key Actions |
| :--- | :--- | :--- | :--- |
| `/login` | Public | [LoginPage.jsx](frontend/src/features/auth/LoginPage.jsx) | Dual-tab entry (**Resident Portal** amber / **Admin Console** cyan), email form login or 1-click demo picker (`All`/`Prosumer`/`Consumer` filters + Operator card), dynamic zone topology preview, `SC` balances, disabled suspended cards, automatic role routing (preserves `location.state.from` within the matching portal). |
| `/user` | `prosumer`, `consumer` | [UserShell.jsx](frontend/src/components/layout/UserShell.jsx) | Redirects to `/user/dashboard`. |
| `/user/dashboard` | `prosumer`, `consumer` | [UserDashboardPage.jsx](frontend/src/features/user/UserDashboardPage.jsx) | Welcome header (name, zone, live zone status, last verified time, optional `Grid Telemetry Live` pill), 4 verified-only KPIs computed from all verified pages (`fetchAllParticipantReadings`), **Simulation**-labeled Solar Time Simulator (`00:00–23:00` + reset to `12:00`), interactive `Street` SVG (`online`/`degraded`/`offline` states + semantic status pill vs import/export feeder wire), **Smart Meter Mode** emulator (`Weather`, `Auto-Generate 1 Reading`, `Auto-Stream My Meter` capped at 15 ticks), manual meter reading submission form (`step="0.001"` kWh, `step="0.01"` battery SoC %, consumer generation locked to `0`), filterable/sortable/paginated readings table (`limit: 10`) with confirmed deletion of unverified rows. |
| `/user/marketplace` | `prosumer`, `consumer` | [Market.jsx](frontend/src/features/marketplace/pages/Market.jsx) | Energy listing cards emphasizing **available kWh** (`remainingKwh`), seller, zone, `SC / kWh`, status badge, expiry countdown; status tabs (`open`, `filled`, `cancelled`, `expired`, `all`), filters (`q`, `zoneId`, `minPrice`, `maxPrice`, `minKwh`, `maxKwh`), all 6 API sorts, `Reset Filters`, pagination (`limit: 9`); **prosumer-only** confirmed listing creation (`step="0.001"`), owner edit modal (`PATCH /api/listings/:id`), confirmed cancel; slide-up **Atomic Trade Preview** drawer with server quote, current/projected balance, remaining stock after purchase, and **stable `Idempotency-Key` preserved across retries**. |
| `/user/ledger` | `prosumer`, `consumer` | [Ledger.jsx](frontend/src/features/ledger/pages/Ledger.jsx) | Immutable personal transaction history with **Energy Ledger**, **Wallet Statement** (`wallet_transactions`), and **Unified Activity** (`energy_ledger ∪ wallet_transactions`) tabs, **Raise Dispute** modal on unreversed `P2P_TRADE` rows, 4 summary KPIs, desktop table + mobile card layout, linked reversal references/reasons, and pagination (`limit: 20`). |
| `/user/disputes` | `prosumer`, `consumer` | [UserDisputesPage.jsx](frontend/src/features/user/UserDisputesPage.jsx) | Resident trade dispute tracker with status filters and `ConfirmDialog`-protected **Withdraw Dispute** (`DELETE /api/disputes/:id`) on open disputes. |
| `/user/impact` | `prosumer`, `consumer` | [UserImpactPage.jsx](frontend/src/features/user/UserImpactPage.jsx) | Verified personal generation & estimated CO₂ offset (`0.45 kg / kWh`, unpaginated), **Verified Carbon Certificates** section (`carbon_certificates`), neighborhood 30-day CO₂ offset, share of grid solar %, zone bars highlighting the resident's zone, and neighborhood trading snapshot table (`SC`). |
| `/admin` | `operator` | [AdminShell.jsx](frontend/src/components/layout/AdminShell.jsx) | Redirects to `/admin/overview`. |
| `/admin/overview` | `operator` | [AdminOverviewPage.jsx](frontend/src/features/admin/AdminOverviewPage.jsx) | Unified cyan Admin Console command center: 4 grouped KPI panels (*Grid Health*, *Energy*, *Marketplace*, *Audit*), 4 operations KPI cards (*Active Smart Meters*, *Open Maintenance*, *Open Disputes*, *Carbon Certificates*), simulation-labeled `Street` visualization, **Virtual Smart-Meter Auto-Telemetry (Simulation)** control panel (`Start`/`Stop`, `Generate 1 Grid Tick Now`, weather/interval/hour/auto-advance, live counters & soft polling), and quick links. |
| `/admin/verifications` | `operator` | [AdminVerificationsPage.jsx](frontend/src/features/admin/AdminVerificationsPage.jsx) | Unverified reading queue (`limit: 20`) with live `AUTO-TELEMETRY RUNNING` pill when active, optional `Auto-refresh (5s)` toggle, participant search (current page), API zone filter, date sort, net kWh comparison, battery SoC, `Approve & Verify`, and `ConfirmDialog`-protected `Reject & Delete`. |
| `/admin/operations` | `operator` | [AdminOperationsPage.jsx](frontend/src/features/admin/AdminOperationsPage.jsx) | Tabs for **Smart Meters** (`DISTINCT` inverter model filter + confirmed status changes), **Grid Maintenance Logs** (create + resolve), **Zone Tariff Plans** (inline edit modal), and **Carbon Certificates** (issue certificate + `GROUP BY ... HAVING` zone summary). |
| `/admin/disputes` | `operator` | [AdminDisputesPage.jsx](frontend/src/features/admin/AdminDisputesPage.jsx) | Trade dispute resolution queue with zone/status filters, `Dismiss`, and `Approve & Reverse Trade` modal invoking atomic append-only ledger reversal + wallet refund/clawback. |
| `/admin/ledger` | `operator` | [AdminLedgerPage.jsx](frontend/src/features/admin/AdminLedgerPage.jsx) | System-wide append-only audit table (+ mobile cards) with `All Types` / `P2P_TRADE` / `REVERSAL` tabs, pagination (`limit: 20`), seller zone resolution, and focused append-only **Reversal dialog** requiring an audit reason (`maxLength={255}`). |
| `/admin/directory` | `operator` | [AdminDirectoryPage.jsx](frontend/src/features/admin/AdminDirectoryPage.jsx) | Microgrid Zones table with `online`/`degraded`/`offline` selector (`ConfirmDialog` before `degraded`/`offline`) and Participants Directory with search, role/status/zone filters, and confirmed `Suspend`/`Restore` controls (self and operators protected). |
| `/admin/analytics` | `operator` | [Analytics.jsx](frontend/src/features/analytics/pages/Analytics.jsx) + [AnalyticsCharts.jsx](frontend/src/features/analytics/components/AnalyticsCharts.jsx) | Calls all 5 analytics endpoints with live `Daily` / `Weekly` / `Monthly` (`groupBy`), UTC date range, and zone filters driving responsive SVG charts: *Energy Generation vs Consumption*, *Trading Volume Over Time*, *Completed vs Reversed Trades*, *Zone Comparison* table, and *Aliased Participant Contribution Ranking* (`P-XXXXXX`). |
| `/`, `*` | Any | `SmartHomeRedirect` | Redirects to `/login` when signed out, `/admin/overview` for operators, or `/user/dashboard` for residents. |
| `/dashboard`, `/market`, `/marketplace`, `/ledger`, `/analytics`, `/analytics/reports` | Redirects | `main.jsx` | Friendly redirects from legacy single-portal URLs to `/user/*` or `/admin/analytics`. |

### Shared UI, Motion & Design Primitives
- **Styling:** [frontend/src/styles/app.css](frontend/src/styles/app.css) — dark layered navy surfaces, Resident amber (`#f59e0b`) + emerald (`#10b981`), unified Admin cyan (`#22d3ee`), semantic rose (`#f43f5e`) for errors/destructive/offline/reversals, responsive breakpoints (`1024px`, `960px`, `768px`, `480px`), collapsible mobile nav drawer, skip link, styled scrollbars, focus-visible rings, and `has-drawer` spacing scoped only to active trade drawer.
- **API Client:** [frontend/src/services/liveApi.js](frontend/src/services/liveApi.js) (`credits()`/`money()` formatted as `SC`, `formatUtcDateTime()`, `formatExpiry()`, `formatHealthStatus()`, `fetchAllParticipantReadings()`, `api.*`).
- **Common Components:** `AppIcons.jsx` (1.85px-stroke inline SVGs), `ConfirmDialog.jsx` (`role="alertdialog"`, Escape handling), `Pager.jsx`, `Street.jsx`.
- **Motion (`motion/react`, `<MotionConfig reducedMotion="user">`):** `AuroraCanvas.jsx`, `BlurText.jsx`, `CountUp.jsx`, `MagneticTabs.jsx`, `SpotlightCard.jsx`.
- **Active Frontend Tests (10 files):** `src/services/__tests__/liveApi.test.js`, `src/components/auth/__tests__/ProtectedRoute.test.jsx`, `src/features/auth/__tests__/LoginPage.test.jsx`, `src/features/user/__tests__/UserDashboardPage.test.jsx`, `src/features/marketplace/__tests__/Market.test.jsx`, `src/features/ledger/__tests__/Ledger.test.jsx`, `src/features/admin/__tests__/{AdminVerificationsPage,AdminLedgerPage,AdminDirectoryPage}.test.jsx`, `src/features/analytics/__tests__/Analytics.test.jsx`.

---

## 3. Complete Feature Matrix (`DATA_SOURCE=mock` vs `DATA_SOURCE=mysql`)

> **Verification status:** `mock` mode is tested live and by automated suites (backend `288`, contract `5`, analytics `25`, frontend `25`). `mysql` mode repositories are unit-tested with mocked `mysql2` pools (`mysqlRepositories.test.js`, `authAndAdmin.test.js`); **live MySQL 8.4 execution has not been verified in this workspace** because the database layer is maintained separately.

| Feature | `DATA_SOURCE=mock` | `DATA_SOURCE=mysql` (Code Inspection) | Parity / Notes |
| :--- | :--- | :--- | :--- |
| Health & readiness (`/health`, `/health/ready`) | Working (`database: 'mock'`) | Implemented (`SELECT 1, @@session.time_zone`) | Returns `503` if pool unreachable; never falls back to mock. |
| Auth accounts & passwordless login | Working (in-memory 10 participants) | Implemented (`SELECT ... FROM participants`) | `POST /api/auth/login` rejects inactive accounts (`403 ACCOUNT_INACTIVE`). |
| Central inactive-account block (`demoIdentity`) | Working (`403 ACCOUNT_INACTIVE`) | Implemented (reads `is_active` from `participants`) | **Gap:** `sp_execute_trade` itself does not re-check `is_active = 1`. |
| Zones list & energy summary | Working (in-memory aggregation) | Implemented (`vw_zone_verified_energy_summary` fast path or derived-table `GROUP BY`) | Fast path (`status=verified`, no date bounds) returns `firstReadingAt: null, lastReadingAt: null`. |
| Zone grid status update (`PATCH /api/zones/:id/status`) | Working | **BLOCKED w/ default grants** | `00_init.sh` & `05_coursework_privileges.sql` grant only `SELECT` on `microgrid_zones` to `solargrid_app` (missing `UPDATE` grant → MySQL error `1142`). |
| Participant list & status toggle | Working | Implemented (`LOWER(full_name) LIKE ?`, `UPDATE participants SET is_active = ?`) | Operators and self cannot be deactivated. |
| Listing capacity (`verifiedSurplus - committed`) | Working (milli-kWh math) | Implemented (`fn_participant_verified_surplus_kwh(?)` + `SUM(CASE ...)`) | Cancelled/expired listings release unsold kWh automatically. |
| Meter reading list, create, verify, delete | Working (auth required, owner self-scoped, unverified-only delete) | Implemented (`INSERT`, `UPDATE`, `DELETE ... WHERE verification_status='unverified'`) | Battery SoC validated to 0–100, max 2dp. |
| Automated Smart-Meter Telemetry (`/api/simulator/*`) | Working (persists `unverified` readings via `readingsService.createReading`) | Compatible via `readingsService.createReading` (zero schema changes; live MySQL run unverified) | Consumers always `0.000 kWh`; operators & suspended accounts skipped; zone `degraded` (`0.55x`) / `offline` (`0.0x`) honored; collision-safe UTC `recordedAt <= now`. |
| Marketplace browse/filter/sort/paginate | Working (6 sorts, derived `expired`) | Implemented (`vw_marketplace_active_listings` + `fn_effective_listing_status`) | **Note:** `fn_effective_listing_status` is declared `DETERMINISTIC` despite calling `UTC_TIMESTAMP(3)`. |
| Listing create / edit / cancel | Working (`runExclusive` queue) | Implemented (`INSERT`/`UPDATE energy_listings`) | **Concurrency note:** `mysqlMarketplaceRepository.runExclusive` is in-process only (no DB row lock on capacity check across multiple Node instances). |
| Trade quote (`POST /api/trades/quote`) | Working — includes `buyerBalance`, `projectedBalance`, `remainingAfterKwh` | Implemented — **omits** `buyerBalance`, `projectedBalance`, `remainingAfterKwh` | Frontend renders `Server N/A` when projection fields are absent (never invents values). |
| Atomic trade execution (`POST /api/trades`, `/execute`) | Working (`mockTradeStore` draft + overlays + fault hooks + idempotency replay) | Implemented (`CALL sp_execute_trade(...)` w/ `FOR UPDATE`, sorted wallet locks, `ER_DUP_ENTRY` replay handling) | Mock `parseRequest` requires string `listingId`; MySQL accepts string or numeric. |
| Ledger history & personal summary (`GET /api/ledger`) | Working — **excludes reversed trades** from `summary` | Implemented (`vw_energy_ledger_enriched`) — **does NOT exclude reversed trades** in `summary` SQL | Known parity bug in `mysqlTradeRepository.js:391-401` (deferred to database owner). |
| Append-only trade reversal (`POST /api/ledger/:entryId/reverse`) | Working (accepts `entryId` or `tradeId`) | Implemented (explicit `READ COMMITTED` tx, `FOR UPDATE` wallets, inserts `REVERSAL`, numeric `energy_ledger.id` only) | Enforces `reason` (1–255 chars), `409 ALREADY_REVERSED`, `409 INSUFFICIENT_SELLER_BALANCE`. |
| Admin overview (`GET /api/admin/overview`) | Working (in-memory scans) | Implemented (5 SQL aggregate queries incl. `vw_marketplace_active_listings` & `vw_energy_ledger_enriched`) | Operator-only (`403` otherwise). |
| Analytics (`/energy`, `/trades`, `/activity`, `/zones`, `/participants`) | Working (`reporting.source.adapter.js` computes `effectiveStatus` incl. `reversed`/`reversal`) | Implemented (`mysqlReportingSource.js` pushes `GROUP BY`, `SUM`, `COUNT`, `AVG`, `JOIN`, derived tables to MySQL) | Privacy-safe hashed `P-XXXXXX` aliases; default 30-day window may appear empty once fixed seed dates (`2026-11-21..2026-12-18`) age out. |
| Persistence across restarts | **In-memory only** (resets on restart) | Persistent in MySQL volume `solargrid_mysql_data` | — |

---

## 4. Exact API Endpoint Reference

All endpoints are mounted in [backend/src/app.js](backend/src/app.js) with `helmet`, `cors`, `morgan` (skipped in `test`), and `express.json({ limit: '10kb' })`.

**Unified Response Envelope (all endpoints):**
- Success: `{ "success": true, "data": ..., "meta": ... }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] } }`
- CORS allows `Content-Type`, `x-demo-participant-id`, `Idempotency-Key`, and exposes `Idempotency-Replayed`.

| Method | Path | Identity / Allowed Roles | Purpose & Validation Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | API liveness check (`status: "ok"`, `dataSource`, `isDemoData`). |
| `GET` | `/health/ready` | Public | Readiness check (`200` mock or connected MySQL + `timeZone`; `503 DB_UNAVAILABLE`). |
| `GET` | `/api/auth/accounts` | Public | Demo accounts grouped into `{ users, admins }` (includes fictional `email`, `walletBalance`, `isActive`). |
| `POST` | `/api/auth/login` | Public | Sign in by `{ email }` OR `{ participantId }`; returns `{ participant, portal }`; `401 INVALID_CREDENTIALS`, `403 ACCOUNT_INACTIVE`. |
| `GET` | `/api/admin/overview` | Required (`operator`) | 9 platform KPIs (`pendingVerifications`, `totalZones`, `onlineZones`, `totalParticipants`, `activeParticipants`, `openListings`, `completedTrades`, `reversedTrades`, `totalVerifiedSurplusKwh`). |
| `GET` | `/api/zones` | Public | List microgrid zones. |
| `GET` | `/api/zones/summary` | Public | Subquery-first zone energy summary (`?zoneId=&from=&to=&status=`; rejects unknown query params). |
| `PATCH` | `/api/zones/:id/status` | Required (`operator`) | Update zone `gridStatus` (`online` \| `degraded` \| `offline`). Rejects non-object JSON body (`400`). |
| `GET` | `/api/participants` | Public | List/search participants (`?role=&zoneId=&q=&page=&limit=`; max `limit: 100`, default `50`). Omits email. |
| `GET` | `/api/participants/:id/listing-capacity` | Public | Returns `{ verifiedSurplusKwh, committedKwh, availableKwh, canCreateListing }`. |
| `PATCH` | `/api/participants/:id/status` | Required (`operator`) | Toggle `isActive` (`boolean \| 0 \| 1`) for non-operators; blocks self-deactivation and operator deactivation (`400`). |
| `GET` | `/api/readings` | Public | Paginated readings (`?zoneId=&participantId=&from=&to=&status=&page=&limit=`; max `limit: 100`, default `20`). |
| `POST` | `/api/readings` | **Required** (`prosumer`, `consumer`, `operator`) | Create reading (starts `unverified`). Rejects server-derived fields (`id`, `zoneId`, `netKwh`, `verificationStatus`). Residents scoped to self (`403 OWNERSHIP_REQUIRED` on mismatch; may omit `participantId`). Operators cannot log for self/operators (`403 OPERATOR_NO_METER`) or suspended residents (`403 ACCOUNT_INACTIVE`). `recordedAt` ISO w/ TZ `<= now`, kWh `0–10000` (3dp), battery SoC `0–100` (2dp). Duplicate `(participantId, recordedAt)` → `409 CONFLICT`. |
| `PATCH` | `/api/readings/:id/verify` | Required (`operator`) | Verify an unverified reading (`403 OPERATOR_ONLY`, `404`, `409 ALREADY_VERIFIED`). |
| `DELETE` | `/api/readings/:id` | Required (owner or `operator`) | Delete an unverified reading (`403 FORBIDDEN`, `404`, `409 CANNOT_DELETE_VERIFIED_READING`). |
| `GET` | `/api/simulator/status` | Required (`prosumer`, `consumer`, `operator`) | Inspect virtual smart-meter simulator status, counters, and recent tick ring buffer (`isSimulation: true`). |
| `POST` | `/api/simulator/start` | Required (`operator`) | Start automated grid-wide telemetry timer (`intervalSec` `5..300`, `weather`, `solarHour` `0..23`, `autoAdvanceHour`, `maxTicks` `1..200`, optional `runImmediately`). Always starts paused on boot. |
| `POST` | `/api/simulator/stop` | Required (`operator`) | Stop automated grid-wide telemetry timer cleanly (`stoppedReason: "operator_stopped"`). |
| `POST` | `/api/simulator/tick` | Required (`operator`) | Execute 1 immediate grid-wide batch of simulated `unverified` readings across active non-operator residents (`weather`, `solarHour`). |
| `POST` | `/api/simulator/generate-self` | Required (`prosumer`, `consumer`) | Generate and save 1 simulated `unverified` reading strictly for `req.actor` (`weather`, `solarHour`). Rejects operators (`403 OPERATOR_NO_METER`) and suspended accounts (`403 ACCOUNT_INACTIVE`). |
| `GET` | `/api/listings` | Optional | Browse/filter/sort/paginate (`?zoneId=&sellerId=&status=&minKwh=&maxKwh=&minPrice=&maxPrice=&q=&sort=&page=&limit=`). Sorts: `newest`, `price_asc`, `price_desc`, `quantity_asc`, `quantity_desc`, `expiry_soonest`. Returns server `actions.{canEdit, canCancel}`. |
| `GET` | `/api/listings/:id` | Optional | Single listing detail with derived `status` and `actions`. |
| `POST` | `/api/listings` | Required (`prosumer`) | Create listing (`quantityKwh` `0.001–100000` 3dp, `pricePerKwh` `0.01–1000` 2dp, optional `expiresAt` `<= 30d`, default `7d`). Rejects derived fields; checks surplus capacity (`409 INSUFFICIENT_SURPLUS`); blocks operators (`403 OPERATOR_CANNOT_TRADE`). |
| `PATCH` | `/api/listings/:id` | Required (seller) | Update open listing (at least one of `quantityKwh`, `pricePerKwh`, `expiresAt`); `quantityKwh > soldKwh`; checks capacity on increase. |
| `PATCH` | `/api/listings/:id/cancel` | Required (seller) | Cancel open listing (`409 LISTING_NOT_OPEN` if filled/cancelled/expired). |
| `POST` | `/api/trades/quote` | Required (non-operator) | Preview server-computed trade quote (`{ listingId, quantityKwh }`). Returns `403 SELF_TRADE_NOT_ALLOWED` / `OPERATOR_CANNOT_TRADE`, `409 LISTING_UNAVAILABLE` / `INSUFFICIENT_QUANTITY`. |
| `POST` | `/api/trades` | Required (non-operator) | Atomic trade execution. Requires `Idempotency-Key` (`^[A-Za-z0-9_-]{8,128}$`). Returns `201` (new) or `200` (replay) with header `Idempotency-Replayed: true\|false`; `409 IDEMPOTENCY_KEY_REUSED` on mismatched payload; `409 INSUFFICIENT_BALANCE`. |
| `POST` | `/api/trades/execute` | Required (non-operator) | Alias for `POST /api/trades`. |
| `GET` | `/api/trades` | Required (scoped; all for `operator`) | List trades (`?role=all\|buyer\|seller&limit=&offset=`; `limit` 1–200 def `50`, `offset >= 0`; invalid values → `400`). |
| `GET` | `/api/trades/:tradeId` | Required (party or `operator`) | Single trade detail (`404` if not found or not party). |
| `POST` | `/api/trades/:tradeId/reverse` | Required (`operator`) | Alias for append-only reversal. |
| `GET` | `/api/ledger` | Required (scoped; all for `operator`) | Paginated append-only ledger (`{ entries, summary }`; `summary` is `null` for operators; invalid `limit`/`offset` → `400`). |
| `POST` | `/api/ledger/:entryId/reverse` | Required (`operator`) | Append-only reversal (`{ reason }` trimmed 1–255 chars). Returns `201 REVERSAL`; `409 ALREADY_REVERSED`, `ENTRY_NOT_REVERSIBLE`, `INSUFFICIENT_SELLER_BALANCE`. |
| `GET` | `/api/analytics/energy` | Optional (no role guard) | Verified reading time series & totals (`?from=&to=&groupBy=day\|week\|month&zoneId=`, max `366` days, default last 30 UTC days; `Cache-Control: private, no-store`). |
| `GET` | `/api/analytics/trades` | Optional (no role guard) | Completed trade time series, volume, settlement (`SC`), and weighted average price. |
| `GET` | `/api/analytics/activity` | Optional (no role guard) | Listing creation periods, listing status summary, and trade status summary (`completed`, `reversed`, `reversal`, `disputed`). |
| `GET` | `/api/analytics/zones` | Optional (no role guard) | Subquery-first zone comparison across energy, trades, and listings (no double counting). |
| `GET` | `/api/analytics/participants` | Optional (viewer-scoped) | Hashed-alias (`P-XXXXXX`) summary only (no names, emails, or balances). Participant sees self-only (`403` without ID); operator sees all (`truncated` flag, `limit` 1–50 def `10`). *Note:* outside `NODE_ENV=production`, requests without `req.actor` fall back to `x-demo-viewer-role` (defaulting to `operator`). |

---

## 5. Database Schema, Triggers, Constraints & Atomic Transaction Flow

Schema files live in `database/tables/` (MySQL 8.4, InnoDB, `utf8mb4_0900_ai_ci`, UTC `DATETIME(3)`). **All 9 foreign keys use `ON DELETE RESTRICT ON UPDATE RESTRICT`** (zero cascading deletes). Mermaid diagram and 1NF–3NF notes: [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md).

### Core 5 Tables & Seed Counts ([01_create_tables.sql](database/tables/01_create_tables.sql), [01_seed_demo_data.sql](database/seed/01_seed_demo_data.sql))
| Table | PK / FK / Unique Constraints | Key `CHECK` Constraints & Indexes | Seed Rows |
| :--- | :--- | :--- | ---: |
| `microgrid_zones` | PK `id` (`INT UNSIGNED AI`); UK `name` | `capacity_kw > 0`; `grid_status ENUM('online','degraded','offline') DEFAULT 'online'` | **3** (2 online, 1 degraded) |
| `participants` | PK `id` (`INT UNSIGNED AI`); FK `zone_id→microgrid_zones`; UK `email` | `opening_balance >= 0 AND wallet_balance >= 0`; `is_active IN (0,1)`; `role <> 'operator' OR (opening_balance=0 AND wallet_balance=0)`. Idx: `(zone_id, role)`, `(full_name)`. | **10** (6 prosumers, 3 consumers, 1 operator `#10`) |
| `meter_readings` | PK `id` (`BIGINT UNSIGNED AI`); FK `participant_id→participants`, `verified_by→participants`; UK `(participant_id, recorded_at)` | `generated_kwh 0..10000`; `consumed_kwh 0..10000`; `battery_soc_pct IS NULL OR 0..100`; verified⇔(`verified_by` & `verified_at` both NOT NULL), unverified⇔both NULL. Idx: `(recorded_at)`, `(verification_status, recorded_at)`, `(verified_by)`. | **252** (`2026-11-21..2026-12-18`: 225 verified, 27 unverified) |
| `energy_listings` | PK `id` (`BIGINT UNSIGNED AI`); FK `seller_id→participants` | `quantity_kwh 0.001..100000`; `remaining_kwh 0..quantity_kwh`; `price_per_kwh 0.01..1000`; `status<>'open' OR remaining_kwh>0`; `status<>'filled' OR remaining_kwh=0`; `(status='cancelled')=(cancelled_at IS NOT NULL)`; `expires_at > created_at`. Idx: `(status, expires_at)`, `(seller_id, status)`, `(price_per_kwh)`, `(created_at)`. | **8** (5 open [1 partly sold, expiring `2027-01-12..17`], 1 filled, 1 cancelled, 1 expired) |
| `energy_ledger` | PK `id` (`BIGINT UNSIGNED AI`); FK `listing_id→energy_listings`, `buyer_id→participants`, `seller_id→participants`, `zone_id→microgrid_zones`, `reverses_ledger_id→energy_ledger`; UK `(buyer_id, idempotency_key)` (`ascii_bin`), UK `(reverses_ledger_id)` | `buyer_id <> seller_id`; `quantity_kwh > 0`; `unit_price 0.01..1000`; `total_amount > 0 AND total_amount = ROUND(quantity_kwh * unit_price, 2)`; `REGEXP_LIKE(idempotency_key, '^[A-Za-z0-9_-]{8,128}$')`; `entry_type='REVERSAL' OR idempotency_key IS NOT NULL`; `(entry_type='REVERSAL')=(reverses_ledger_id IS NOT NULL)`; `entry_type='P2P_TRADE' OR reason IS NOT NULL`. Idx: `(listing_id)`, `(buyer_id, created_at)`, `(seller_id, created_at)`, `(zone_id, created_at)`. | **4** (`P2P_TRADE`, 0 reversals) |

### Triggers, Views, UDFs & Stored Procedure
- **Triggers ([02_ledger_immutability_triggers.sql](database/tables/02_ledger_immutability_triggers.sql)):**
  - `trg_energy_ledger_block_update` (`BEFORE UPDATE ON energy_ledger` → `SIGNAL SQLSTATE '45000'`).
  - `trg_energy_ledger_block_delete` (`BEFORE DELETE ON energy_ledger` → `SIGNAL SQLSTATE '45000'`).
- **Views ([01_views.sql](database/programmable/01_views.sql)):**
  - `vw_zone_verified_energy_summary` — subquery-first verified reading totals + CO₂ est. per zone (used by `mysqlEnergyRepository`, `mysqlReportingSource`).
  - `vw_marketplace_active_listings` — listings joined with seller/zone, `sold_kwh`, `remaining_value_credits`, derived `effective_status` (used by `mysqlMarketplaceRepository`, `admin.routes.js`).
  - `vw_energy_ledger_enriched` — ledger joined with buyer/seller/zone snapshot + derived `effective_status` via `EXISTS` (used by `mysqlTradeRepository`, `mysqlReportingSource`, `admin.routes.js`).
- **User-Defined Functions ([02_functions_and_procedures.sql](database/programmable/02_functions_and_procedures.sql)):**
  - `fn_participant_verified_surplus_kwh(p_participant_id)` — verified `SUM(generated_kwh - consumed_kwh)`.
  - `fn_effective_listing_status(p_status, p_expires_at)` — maps stored `'open'` past `UTC_TIMESTAMP(3)` to `'expired'`. *(Declared `DETERMINISTIC` — should be changed to `NOT DETERMINISTIC` by the DB owner.)*
- **Stored Procedure ([02_functions_and_procedures.sql](database/programmable/02_functions_and_procedures.sql)):**
  - `sp_execute_trade(p_listing_id, p_buyer_id, p_quantity_kwh, p_idempotency_key, OUT p_ledger_id, OUT p_total_amount)` — called live by `mysqlTradeRepository.js:241`.

### Additional SQL Scripts in `database/`
- `database/docker-init/00_init.sh`: deterministic Docker boot loader + least-privilege `GRANT`s for `MYSQL_USER`.
- `database/queries/01_verify_schema_and_seed.sql`: read-only schema, index, trigger, reconciliation, and invariant checks (`I1–I7`, `DQ1–DQ7`, `V01–V11`).
- `database/queries/02_constraint_negative_tests.sql`: 36 constraint/trigger negative + control tests (`N01–N36`) wrapped in `ROLLBACK`.
- `database/queries/03_coursework_queries.sql`: standalone `Q01–Q14` covering `DISTINCT`, `HAVING`, `UNION`, `EXISTS`/`NOT EXISTS`, `IN` subquery, joins, self-join, `LIKE`, string functions. *(Note: `DISTINCT`, `HAVING`, and `UNION` are currently in `03_coursework_queries.sql` only, not in live backend SQL.)*
- `database/queries/04_coursework_dml_and_transactions.sql`: temp-table DDL/DML + real-table `ROLLBACK` demo.
- `database/queries/05_coursework_privileges.sql`: `CREATE USER`, `GRANT`, and `REVOKE` demo for `solargrid_app` and `solargrid_reader`. *(Contains a `REVOKE` statement that throws error `1147` if privileges were never granted first, and lacks `UPDATE` on `microgrid_zones`.)*
- `database/member_contributions/`: `README.md` + `member1_microgrid_zones.sql` .. `member5_energy_ledger.sql` (standalone safe-rollback evidence files, one per table).

### Atomic Trade Execution & Reversal Flows
```mermaid
sequenceDiagram
    participant C as Client (Market.jsx)
    participant API as Express (/api/trades)
    participant Repo as mysqlTradeRepository / mockTradeStore
    participant DB as MySQL (sp_execute_trade)

    C->>API: POST /api/trades (X-Demo-Participant-Id, Idempotency-Key, listingId, quantityKwh)
    API->>Repo: Validate actor active, role != operator, key format, quantity > 0 (max 3dp)
    Repo->>DB: Lookup (buyer_id, idempotency_key) in vw_energy_ledger_enriched
    alt Replay with matching payload
        Repo-->>C: 200 OK (Idempotency-Replayed: true, original trade)
    else Reused key with different payload
        Repo-->>C: 409 IDEMPOTENCY_KEY_REUSED
    else New trade
        Repo->>DB: CALL sp_execute_trade(...) [START TRANSACTION]
        DB->>DB: SELECT listing FOR UPDATE (check open, not expired, not self-trade, qty <= remaining)
        DB->>DB: Lock buyer & seller wallets ORDER BY id ASC FOR UPDATE (LEAST/GREATEST prevents deadlocks)
        DB->>DB: Derive total = ROUND(qty * price, 2); check buyer_balance >= total
        DB->>DB: UPDATE energy_listings (optimistic remaining check; 'filled' if 0)
        DB->>DB: UPDATE participants (debit buyer, credit seller)
        DB->>DB: INSERT INTO energy_ledger (entry_type='P2P_TRADE', snapshot zone & unit_price)
        alt Any SQLEXCEPTION / constraint failure
            DB-->>Repo: EXIT HANDLER -> ROLLBACK & RESIGNAL (zero partial changes)
            Repo-->>C: Mapped 400/403/404/409 TradeError (ER_DUP_ENTRY triggers replay lookup)
        else Success
            DB-->>Repo: COMMIT; return OUT p_ledger_id, p_total_amount
            Repo-->>C: 201 Created (Idempotency-Replayed: false)
        end
    end
```

- **Mock Mode (`mockTradeStore.js`):** Serializes via `listingPort.runExclusive`, clones state into a `draft` plus listing/wallet overlays, executes all checks and writes, and swaps overlays + draft atomically on commit (any thrown error discards everything).
- **Append-Only Reversal (`mysqlTradeRepository.js:reverse`):** Runs in an explicit `READ COMMITTED` transaction (no `UPDATE`/`DELETE` on `energy_ledger`), verifies `entry_type='P2P_TRADE'` and no existing reversal, locks wallets in sorted ID order `FOR UPDATE`, verifies `seller.wallet_balance >= total_amount`, debits seller, credits buyer, inserts a `REVERSAL` row (`reverses_ledger_id`, `reason`), catches concurrent `ER_DUP_ENTRY` → rollback + `409 ALREADY_REVERSED`, and commits.

---

## 6. How Group Members Switch to Live MySQL 8.4 Later

### Step 1 — Pre-Flight Database Owner Fixes (Do Before Live Switch)
1. Grant `UPDATE` on `solargrid_ledger.microgrid_zones` to `solargrid_app` in `database/docker-init/00_init.sh` and `database/queries/05_coursework_privileges.sql` (fixes `PATCH /api/zones/:id/status`).
2. Fix `REVOKE UPDATE, DELETE ON energy_ledger` ordering in `database/queries/05_coursework_privileges.sql` (avoids error `1147` if never granted).
3. Declare `fn_effective_listing_status` as `NOT DETERMINISTIC` (or accept `p_now`) in `database/programmable/02_functions_and_procedures.sql`.
4. Fix `mysqlTradeRepository.js` `listLedger()` summary SQL to exclude reversed `P2P_TRADE` rows (parity with mock mode).
5. Add `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` to `mysqlTradeRepository.js` `quote()`.
6. Validate `is_active = 1` inside `sp_execute_trade` for buyer and seller.
7. Refresh fixed timestamps in `database/seed/01_seed_demo_data.sql` if demoing after `2027-01-12` (so listings remain open and default 30-day analytics stay populated).

### Step 2 — Start MySQL 8.4 via Docker Compose
From the repository root:
```powershell
docker compose up -d
docker compose ps   # wait until solargrid-mysql reports "healthy"
```
On first boot, `database/docker-init/00_init.sh` automatically applies:
1. `database/tables/01_create_tables.sql`
2. `database/tables/02_ledger_immutability_triggers.sql`
3. `database/programmable/01_views.sql`
4. `database/programmable/02_functions_and_procedures.sql`
5. `database/seed/01_seed_demo_data.sql`
6. Least-privilege `GRANT`s for `MYSQL_USER` (`solargrid_app`).

*(To reset and re-run init scripts from scratch: `docker compose down -v; docker compose up -d`.)*

### Step 3 — Update `backend/.env` & Restart Servers
```env
DATA_SOURCE=mysql
DB_HOST=localhost
DB_PORT=3306
DB_USER=solargrid_app
DB_PASSWORD=change_me
DB_NAME=solargrid_ledger
DB_POOL_SIZE=10
REPORTING_ALIAS_SALT=change-me-demo-salt
```
Restart both terminals:
```powershell
# Terminal 1 (Backend)
cd c:\MAIN_DRIVE\B\solargrid-ledger\backend
npm run dev

# Terminal 2 (Frontend — no code changes required)
cd c:\MAIN_DRIVE\B\solargrid-ledger\frontend
npm run dev
```
Startup logs should print `[startup] Connected to MySQL (solargrid_ledger, session time_zone=+00:00)`, and the UI readiness pill on `http://localhost:5173/login` should switch from **`Mock API`** to **`MySQL Live`**.

### Step 4 — Run Live MySQL 8.4 Verification
```powershell
# 1. Shared repository contract suite against live MySQL (fresh seeded DB)
cd c:\MAIN_DRIVE\B\solargrid-ledger\backend
$env:RUN_MYSQL_CONTRACT_TESTS="true"; $env:DATA_SOURCE="mysql"; npx vitest run tests/repositoryContract.test.js

# 2. Schema, invariant (I1-I7, DQ1-DQ7), and reconciliation verification
Get-Content database/queries/01_verify_schema_and_seed.sql -Raw | docker exec -i solargrid-mysql mysql -u root -p solargrid_ledger

# 3. Trigger immutability smoke test (both must fail with ERROR 1644 / SQLSTATE 45000)
docker exec -it solargrid-mysql mysql -u root -p solargrid_ledger -e "UPDATE energy_ledger SET reason = 'tamper' WHERE id = 1;"
docker exec -it solargrid-mysql mysql -u root -p solargrid_ledger -e "DELETE FROM energy_ledger WHERE id = 1;"
```
For negative constraint tests (`02_constraint_negative_tests.sql`), create a separate scratch database named `solargrid_ledger_test` (do not run against the working database).

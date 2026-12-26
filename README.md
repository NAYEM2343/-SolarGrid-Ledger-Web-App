# SolarGrid Ledger

**Rooftop Solar Microgrid & Peer-to-Peer Energy Ledger**

SolarGrid Ledger is a **CSE 384 Database Design Lab** full-stack web application that models neighborhood rooftop solar generation and consumption across microgrid zones, enables peer-to-peer (P2P) energy trading with atomic Solar Credit (`SC`) settlement, and preserves an immutable, append-only transaction ledger with full operator oversight.

- **Real-world problem:** Neighborhood solar prosumers produce excess electricity without a transparent, auditable way to verify generation, trade surplus energy locally, or resolve billing disputes.
- **Solution:** Separate **Resident** and **Grid Operator** portals backed by strict role checks, verified-only surplus calculations, server-quoted atomic trades with `Idempotency-Key` replay protection, automatic background smart-meter telemetry entering as `unverified`, and an append-only ledger where corrections happen only through linked `REVERSAL` entries.

> **Current runtime status:** The app runs **out-of-the-box in `DATA_SOURCE=mock` mode** with deterministic fictional demo data and automatic background smart-meter telemetry. MySQL 8.4 repositories and SQL scripts exist for the **5 core tables** (`DATA_SOURCE=mysql`); the **6 expanded domain tables** are currently implemented in `mock` mode and documented for group MySQL 8.4 integration. **Live MySQL 8.4 was not run/verified in this environment.**

---

## Key Features & Dual Portals

### Portal Entry — `/login`
- **Email / Gmail or User ID** login toggle paired with a **required unique per-user access code (`SG-XXXXXX`)**, deterministically derived server-side (`backend/src/modules/auth/accessCode.js`) so zero database schema changes are needed.
- **Quick Demo Access** lists resident and operator accounts alongside their `#ID` and `SG-XXXXXX` code for one-click classroom sign-in.
- Suspended accounts (`isActive === false`) are blocked centrally with `403 ACCOUNT_INACTIVE` across login and protected API routes.
- Global **`Day` / `Night`** theme switcher in the header (`Archivo` font, saved in `localStorage['sg-theme']`), applying across `/login`, `/user/*`, and `/admin/*`.
- **Academic disclaimer:** Access codes and `X-Demo-Participant-Id` are **course-demo identity controls only**, not production authentication or password hashing.

### Resident Portal (`/user/*`)
- **`/user/dashboard` (`My Home`):** Verified-only personal energy KPIs across all verified readings (never truncated to the visible table page), `Smart Meter · Auto-Syncing` indicator, assigned smart meter & active zone tariff cards, interactive **`Street`** microgrid visualization with **Day / Twilight / Night** sky modes (`0%` visual solar curve at night), manual meter reading form (locked to self, `step="0.001"` kWh, `step="0.01"` battery SoC %), and paginated reading history with confirmed deletion of `unverified` readings only.
- **`/user/marketplace` (`Market`):** Filterable, sortable, paginated (`limit: 9`) P2P listings showing **available kWh**, prosumer listing creation (`step="0.001"`, tariff price-band enforcement), listing edit (`PATCH /api/listings/:id`) and cancel, and slide-up **Atomic Trade Preview** drawer with server-quoted totals (`SC`), projected balances (mock mode), remaining stock, and retry-safe `Idempotency-Key` preservation.
- **`/user/ledger` (`My Wallet`):** Three tabs — immutable **Energy Ledger** (`energy_ledger`), **Wallet Statement** (`wallet_transactions`), and **Unified Activity** (`/api/wallets/activity`). Includes a **Raise Dispute** modal on unreversed `P2P_TRADE` rows and zero edit/delete controls on ledger rows.
- **`/user/disputes` (`Disputes`):** View resident/counterparty disputes and withdraw `open` disputes (`DELETE /api/disputes/:id`) behind a confirmation dialog.
- **`/user/impact` (`Impact`):** Verified generation, estimated CO₂ offset (`0.45 kg / kWh`), issued **`carbon_certificates`**, zone comparison bars, and 30-day trading snapshot.

### Admin / Grid Operator Console (`/admin/*`)
- **`/admin/overview` (`Overview`):** 4 grouped operational KPI panels (*Grid Health*, *Energy*, *Marketplace*, *Audit*) plus 4 operations KPI cards (*Active Smart Meters*, *Open Maintenance*, *Open Disputes*, *Carbon Certificates*), `Smart-Meter Feed · Live` badge (automatic background feed — no manual simulator control panels), `Street` topology with Day/Night toggle, and quick links.
- **`/admin/verifications` (`Verifications`):** Unverified reading queue (receiving live background telemetry rows) with participant search, zone filter, date sort, pagination, `Approve & Verify`, and confirmed `Reject / Delete`.
- **`/admin/operations` (`Operations`):** **Smart Meters** registry with `DISTINCT` inverter model filter and confirmed status switches (auto-logs maintenance), **Grid Maintenance Logs** (create & resolve), **Zone Tariff Plans** (edit min/max `SC/kWh`, feed-in rate, CO₂ factor), and **Carbon Certificates** issuance + zone `HAVING` summary.
- **`/admin/disputes` (`Disputes`):** Operator queue to dismiss disputes or approve & atomically post a linked `REVERSAL` entry with wallet refund/clawback.
- **`/admin/ledger` (`Audit Ledger`):** System-wide append-only ledger with filters, pagination, and audit-reasoned `REVERSAL` dialog.
- **`/admin/directory` (`Directory`):** Microgrid zone status controls (`online` / `degraded` / `offline`), participant directory with **Access Code** column and confirmed suspend/restore actions, and an **`Add user`** modal (`POST /api/participants`) that creates active residents (`prosumer` / `consumer`, server-default `0.00 SC`) and displays a **post-creation credentials card** with copyable `User ID` and `SG-XXXXXX` code.
- **`/admin/analytics` (`Analytics`):** Live calls to `/energy`, `/trades`, `/activity`, `/zones`, and `/participants` with `Daily` / `Weekly` / `Monthly` (`groupBy`), UTC date range, and zone filters driving responsive SVG charts and privacy-preserving hashed participant aliases (`P-XXXXXX`).

*(Legacy paths `/dashboard`, `/market`, `/marketplace`, `/ledger`, `/analytics`, and `/analytics/reports` redirect to their dual-portal equivalents.)*

### Automatic Background Smart-Meter Telemetry
- Starts automatically when `backend/src/server.js` boots (strictly disabled when `NODE_ENV=test` or `AUTO_TELEMETRY_ENABLED=false`).
- Persists readings through `readingsService.createReading` as `unverified` (`verified_by = null`, `verified_at = null`), respecting consumer `0.000 kWh`, operator/suspended exclusion, zone `gridStatus` (`online` `1.0`, `degraded` `0.55`, `offline` `0.0`), and `smart_meters.meterStatus` (`maintenance`/`faulty` → `0.000 kWh`).
- Configurable in `backend/.env`: `AUTO_TELEMETRY_ENABLED=true`, `AUTO_TELEMETRY_INTERVAL_SEC=30` (clamped `10–300`), `AUTO_TELEMETRY_MAX_TICKS=40` (clamped `1–1000`; caps mock dev queue growth at `~360` unverified readings per session). Manual HTTP start/stop/tick/generate-self endpoints have been removed; only read-only `GET /api/simulator/status` remains.
- Optional course-demo access-code salt: `ACCESS_CODE_SALT=change-me-demo-salt` in `backend/.env.example`.

---

## Database Architecture (1 Login/Accounts Table + 10 Counted Domain Tables)

`participants` serves as the accounts/login table (not counted among the 10 domain feature tables). See [docs/DATABASE_10_TABLE_CONTRACT.md](docs/DATABASE_10_TABLE_CONTRACT.md) for full column specs and 5-member SQL ownership mapping.

| Category | Table Name | Purpose | `mock` Mode | `mysql` Mode (`database/` & repos) |
| :--- | :--- | :--- | :--- | :--- |
| Login / Accounts | `participants` | Prosumer, consumer, and operator accounts, zones, cached wallets, `is_active` | Implemented (incl. `POST /api/participants`) | Schema + repo implemented (**missing `INSERT` grant** in privilege scripts) |
| Domain #1 | `microgrid_zones` | Neighborhood clusters, rated `capacity_kw`, `grid_status` | Implemented | Schema + repo implemented (**missing `UPDATE` grant** in privilege scripts) |
| Domain #2 | `meter_readings` | Time-series kWh generation/consumption, battery SoC, verification workflow | Implemented (+ auto-telemetry) | Schema + repo implemented |
| Domain #3 | `energy_listings` | Prosumer offers, unsold stock, derived effective `expired` status | Implemented (+ tariff band check) | Schema + repo implemented (no tariff table check yet) |
| Domain #4 | `energy_ledger` | Append-only `P2P_TRADE` / `REVERSAL` settlement log (DB immutability triggers) | Implemented | Schema + triggers + views + `sp_execute_trade` + repo implemented |
| Domain #5 | `smart_meters` | Physical meter serials, inverter models (`DISTINCT` query), meter status | Implemented (`/api/meters`) | Blueprint only (`operations: null` → `404` in MySQL mode) |
| Domain #6 | `tariff_plans` | Zone P2P min/max `SC/kWh` bounds, feed-in rate, CO₂ factor | Implemented (`/api/tariffs`) | Blueprint only (`operations: null` → `404` in MySQL mode) |
| Domain #7 | `wallet_transactions` | Append-only credit/debit statement + unified `UNION` feed | Implemented (`/api/wallets`) | Blueprint only (`operations: null` → `404` in MySQL mode) |
| Domain #8 | `grid_maintenance_logs` | Zone/meter outage, degradation, inspection, fault, and restore logs | Implemented (`/api/maintenance`) | Blueprint only (`operations: null` → `404` in MySQL mode) |
| Domain #9 | `trade_disputes` | Buyer/seller disputes on unreversed trades; withdraw (`DELETE`) or reverse | Implemented (`/api/disputes`) | Blueprint only (`operations: null` → `404` in MySQL mode) |
| Domain #10 | `carbon_certificates` | Verified CO₂ offset certificates + zone `GROUP BY ... HAVING` summary | Implemented (`/api/certificates`) | Blueprint only (`operations: null` → `404` in MySQL mode) |

---

## Tech Stack & Repository Structure

### Exact Dependency Versions (`package.json`)
- **Backend (`backend/package.json`):** Node.js 18+ (ES modules), `express` `^4.21.1`, `mysql2` `^3.11.5`, `cors` `^2.8.5`, `dotenv` `^16.4.7`, `helmet` `^8.0.0`, `morgan` `^1.10.0` (dev: `vitest` `^2.1.8`, `supertest` `^7.0.0`). Raw parameterized SQL only — no ORM.
- **Frontend (`frontend/package.json`):** `react` `^18.3.1`, `react-dom` `^18.3.1`, `react-router-dom` `^6.28.0`, `motion` `^12.0.0` (dev: `vite` `^5.4.11`, `@vitejs/plugin-react` `^4.3.4`, `vitest` `^2.1.8`, `@testing-library/react` `^16.1.0`, `@testing-library/jest-dom` `^6.6.3`, `jsdom` `^25.0.1`). Font: `Archivo` (Google Fonts).
- **Database:** MySQL `8.4` (InnoDB, `utf8mb4`, UTC `DATETIME(3)`) via `docker-compose.yml`.

### Top-Level Structure
```text
solargrid-ledger/
├── backend/                  # Express REST API, mock/mysql repositories, auto-telemetry, tests
│   ├── src/modules/          # auth, admin, zones, participants, readings, listings, trades,
│   │                         # analytics, meters, tariffs, wallets, maintenance, disputes, certificates
│   ├── src/repositories/     # mock/ (1+10 tables) and mysql/ (core 5 tables)
│   ├── src/simulator/        # Automatic background smart-meter telemetry engine
│   └── tests/                # Contract, simulator, and 10-domain-table tests
├── frontend/                 # React + Vite dual-portal SPA (Day / Night themes)
│   └── src/
│       ├── app/main.jsx      # Router & portal guards
│       ├── components/       # auth, common, data-display (Street), layout (Shells), motion
│       ├── features/         # auth, user, admin, marketplace, ledger, analytics
│       ├── services/         # liveApi.js & session.jsx
│       └── styles/app.css    # Design tokens (Day & Night) and responsive layout
├── database/                 # MySQL 8.4 DDL, immutability triggers, views, UDF/SP, seed,
│                             # coursework queries, privileges, docker-init, member_contributions
├── docs/                     # API_CONTRACT, DATABASE_SCHEMA, DATABASE_10_TABLE_CONTRACT,
│                             # MYSQL_HANDOFF_GUIDE, ER_DIAGRAM, COURSEWORK_SQL_COVERAGE, etc.
├── docker-compose.yml        # MySQL 8.4 local container setup
├── DESIGN.md                 # Day / Night theme tokens & visual rules
└── README.md
```

---

## Quick Start (Clone or Download ZIP from GitHub)

### Prerequisites
- **Node.js 18+** and `npm` (Docker is **not** required for the default `mock` mode).

### 1. Start the Backend (`http://localhost:5000`)

**PowerShell (Windows):**
```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run dev
```

**Bash (macOS / Linux / Git Bash):**
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
*(Even if `.env` is skipped, `backend/src/config/env.js` defaults to `PORT=5000`, `DATA_SOURCE=mock`, `CORS_ORIGIN=http://localhost:5173`, `AUTO_TELEMETRY_ENABLED=true`, `AUTO_TELEMETRY_INTERVAL_SEC=30`, and `AUTO_TELEMETRY_MAX_TICKS=40`.)*

### 2. Start the Frontend (`http://localhost:5173`)

**PowerShell (Windows):**
```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

**Bash (macOS / Linux / Git Bash):**
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

### 3. Open the App
Open **`http://localhost:5173`** in your browser.
> **Important:** Use **`http://localhost:5173`**, **not** `http://127.0.0.1:5173` — the default `CORS_ORIGIN` in `backend/.env.example` allows `http://localhost:5173` only, so `127.0.0.1` will fail API requests with a CORS error.

Units across the app: **`SC`** (fictional demo Solar Credits, not real currency), **`kWh`** (energy), **`kg CO₂`** (estimated at `0.45 kg / kWh`).

---

## Demo Login Accounts

Every seeded account starts active (`isActive: true`). On `/login`, you can sign in with **one click** under **Quick Demo Access**, or enter **Email / Gmail** or **User ID** plus the account's unique **`SG-XXXXXX`** access code (shown on both `/login` and `/admin/directory`).

| ID | Name | Role | Zone | Email | Starting Balance (`SC`) | Portal |
| :---: | :--- | :--- | :--- | :--- | ---: | :--- |
| `1` | Amina Rahman | `prosumer` | Riverside Cluster | `amina.rahman@example.test` | `538.75` | Resident (`/user/*`) |
| `2` | Tariq Hossain | `prosumer` | Riverside Cluster | `tariq.hossain@example.test` | `350.00` | Resident (`/user/*`) |
| `3` | Selina Karim | `consumer` | Riverside Cluster | `selina.karim@example.test` | `106.34` | Resident (`/user/*`) |
| `4` | Imran Chowdhury | `prosumer` | Hillcrest Cluster | `imran.chowdhury@example.test` | `300.00` | Resident (`/user/*`) |
| `5` | Farah Ahmed | `prosumer` | Hillcrest Cluster | `farah.ahmed@example.test` | `133.60` | Resident (`/user/*`) |
| `6` | Jahid Mondal | `consumer` | Hillcrest Cluster | `jahid.mondal@example.test` | `104.91` | Resident (`/user/*`) |
| `7` | Nusrat Jahan | `prosumer` | Lakeside Cluster | `nusrat.jahan@example.test` | `424.00` | Resident (`/user/*`) |
| `8` | Rafiq Uddin | `prosumer` | Lakeside Cluster | `rafiq.uddin@example.test` | `260.00` | Resident (`/user/*`) |
| `9` | Mitu Akter | `consumer` | Lakeside Cluster | `mitu.akter@example.test` | `2.40` | Resident (`/user/*`) |
| `10` | Kamal Sarker | `operator` | Riverside Cluster | `kamal.sarker@example.test` | `0.00` | Admin (`/admin/*`) |

*(New accounts created via **Admin → Directory → Add user** start active with `0.00 SC` and receive their own `ID` and `SG-XXXXXX` code in memory during mock mode.)*

---

## Testing & Build Commands

```bash
# Backend
cd backend
npm test                # Vitest + Supertest (16 files, 309 tests)
npm run test:contract   # Repository contract suite (mock; 5 tests)
npm run test:analytics  # Node built-in analytics tests (25 tests)

# Frontend
cd frontend
npm test                # Vitest + React Testing Library (16 files, 36 tests)
npm run build           # Production Vite bundle -> frontend/dist/
```

All unified API envelopes:
- Success: `{ "success": true, "data": {}, "meta": {} }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }`

---

## Switching to Live MySQL 8.4 (Group Database Integration)

1. Start MySQL 8.4 via Docker Compose (`docker compose up -d mysql`).
2. Set `DATA_SOURCE=mysql` and `DB_*` values in `backend/.env`.
3. Follow [docs/MYSQL_TEAM_HANDOFF.md](docs/MYSQL_TEAM_HANDOFF.md) (complete SQL/repository fix list & verification commands) and [docs/DATABASE_10_TABLE_CONTRACT.md](docs/DATABASE_10_TABLE_CONTRACT.md) (6 missing domain table schemas & method contracts). All existing SQL files under `database/` and `backend/src/repositories/mysql/` are preserved untouched for group members.

### Key Deferred Database / Integration Items
1. Add `GRANT UPDATE ON solargrid_ledger.microgrid_zones` and `GRANT INSERT ON solargrid_ledger.participants` to `'solargrid_app'` in `database/docker-init/00_init.sh` and `database/queries/05_coursework_privileges.sql` (prevents MySQL error `1142` on `PATCH /api/zones/:id/status` and `POST /api/participants`).
2. Fix `REVOKE UPDATE, DELETE ON energy_ledger` in `05_coursework_privileges.sql` (error `1147` if not previously granted).
3. Change `fn_effective_listing_status` from `DETERMINISTIC` to `NOT DETERMINISTIC` (it calls `UTC_TIMESTAMP(3)`).
4. Match `mysqlTradeRepository.js` `listLedger()` summary (exclude reversed trades) and `quote()` response fields (`buyerBalance`, `projectedBalance`, `remainingAfterKwh`) with mock mode.
5. Check `is_active = 1` inside `sp_execute_trade` for defense in depth.
6. Implement MySQL DDL + repositories for the 6 expanded tables (`smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, `carbon_certificates`) so `/api/meters`, `/api/tariffs`, `/api/wallets`, `/api/maintenance`, `/api/disputes`, and `/api/certificates` work in `DATA_SOURCE=mysql`.
7. Refresh fixed seed timestamps in `database/seed/01_seed_demo_data.sql` before demos after `2027-01-12`.
8. Run `RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql npx vitest run tests/repositoryContract.test.js` against a live MySQL 8.4 instance.

---

## Further Documentation
- [docs/MYSQL_TEAM_HANDOFF.md](docs/MYSQL_TEAM_HANDOFF.md) — **Start here for group members:** exact SQL fixes, 6-table MySQL scope, & live testing steps
- [docs/CSE384_SQL_REQUIREMENTS_MATRIX.md](docs/CSE384_SQL_REQUIREMENTS_MATRIX.md) — Complete CSE 384 SQL rubric → SQL file → repo → API → test mapping
- [docs/TEAM_DATABASE_CONTRIBUTIONS.md](docs/TEAM_DATABASE_CONTRIBUTIONS.md) — Balanced 5-member table allocation (2 domain tables each + shared `participants`)
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — Complete REST API reference
- [docs/SYSTEM_FULL_OVERVIEW.md](docs/SYSTEM_FULL_OVERVIEW.md) — Portal & backend overview
- [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) & [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md) — Core 5-table schema, E-R diagram, & planned 6-table blueprint
- [docs/DATABASE_10_TABLE_CONTRACT.md](docs/DATABASE_10_TABLE_CONTRACT.md) — 1+10 table blueprint & repository interface
- [docs/IMPLEMENTATION_PROGRESS.md](docs/IMPLEMENTATION_PROGRESS.md) — Master prompt phase-by-phase log
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) & [docs/TESTING_AND_LIMITATIONS.md](docs/TESTING_AND_LIMITATIONS.md)

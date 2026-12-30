# SolarGrid Ledger

**Localized Rooftop Solar Microgrid & Peer-to-Peer Energy Ledger**

SolarGrid Ledger is a **CSE 384 Database Design Lab** full-stack web application modeling **three electrically isolated neighborhood microgrids** in Bangladesh — **Mirpur (Dhaka)**, **Dhanmondi (Dhaka)**, and **Agrabad (Chattogram)** (fictional sample locations, **not** connected to BPDB, DESCO, DPDC, NESCO, BREB, or SREDA).

- **Microgrid isolation:** Energy cannot flow between disconnected zones. Cross-zone trades are rejected by the backend (`409 CROSS_ZONE_TRADE_NOT_ALLOWED`) unless an explicit interconnection corridor is enabled with capacity and line-loss rules (`DEFAULT_INTERCONNECTIONS`, all 3 disabled by default).
- **Conserved interval energy balance:** Every microgrid interval satisfies:
  `Generation + Grid Import + Battery Discharge = Served Consumption + Battery Charge + Grid Export + Losses + Curtailed Energy`
  computed in integer milli-kWh (`backend/src/microgrid/microgridEngine.js`). Unmet demand (load shedding during islanded deficit) is tracked separately.
- **Energy vs. money separation:** Electricity is tracked in **`kWh`** (power limits in **`kW`**). Wallets and trades use **Bangladesh taka (`BDT`, `৳`, `en-IN` grouping, integer paisa arithmetic — fictional demo money)**.
- **Timezone:** All timestamps are stored/transmitted in UTC ISO-8601 and displayed/grouped in **`Asia/Dhaka` (`UTC+06:00`, labelled "Dhaka time")**.

> **Current runtime status:** Complete in **`DATA_SOURCE=mock`** mode with deterministic, fully reconciled local microgrid seed data and automatic background smart-meter telemetry. Group-owned MySQL 8.4 files (`database/`, `docker-compose.yml`, `backend/src/config/db.js`, `backend/src/repositories/mysql/`, `mysqlReportingSource.js`) were **not modified** and live MySQL 8.4 was **not run/verified** in this environment. See [docs/MYSQL_HANDOFF_GUIDE.md](docs/MYSQL_HANDOFF_GUIDE.md) for all pending database work.

---

## Quick Start (Clone or Download ZIP from GitHub)

Requires **Node.js 18+** and `npm` (Docker is **not** required for default mock mode).

### 1. Backend (`http://localhost:5000`)
```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run dev
```
*(In `backend/.env.example`: `DATA_SOURCE=mock`, `DEMO_MODE=true` for classroom Quick Demo Login, `SESSION_SECRET=...`, `ACCESS_CODE_SALT=...`, `AUTO_TELEMETRY_ENABLED=true`. Even without creating `.env`, `DEMO_MODE` defaults to `true` in `development` so downloading the GitHub ZIP on another PC immediately shows **2 one-click demo logins** — **Demo User** (`Amina Rahman`, `#1`, Mirpur) and **Demo Admin** (`Kamal Sarker`, `#10`, Mirpur). In `production` and `test`, `DEMO_MODE` defaults to **`false`**, and `NODE_ENV=production` refuses startup if `SESSION_SECRET` or `ACCESS_CODE_SALT` is missing or a placeholder.)*

### 2. Frontend (`http://localhost:5173`)
```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

*(Bash: replace `Copy-Item` with `cp`.)*

---

## Authentication & Security Architecture

- **`POST /api/auth/login`:** Accepts `{ email }` or `{ participantId }` plus `{ accessCode }`. Returns an **HMAC-SHA256 signed expiring Bearer token** (`token`, `expiresAt`, default 8h TTL) plus `{ participant, portal }`. Never returns `accessCode`.
- **Rate limiting & anti-enumeration:** Failed logins are rate-limited (`10` failures / `15 min` → `429 TOO_MANY_ATTEMPTS`) with a single generic error (`401 INVALID_CREDENTIALS`, `"Invalid credentials or access code."`).
- **`DEMO_MODE` gating:** `GET /api/auth/accounts` returns `403` when `DEMO_MODE=false` (default in `production` and `test`). In local `development`, it enables 2 prominent one-click demo logins (**Demo User** and **Demo Admin**) plus a collapsible list of extra test residents.
- **Header restriction:** `X-Demo-Participant-Id` is accepted **only** when `NODE_ENV=test` (strictly disabled in development/production).
- **Protected personal routes:** `/api/auth/me`, `/api/participants` (strips other residents' wallet balances for non-operators), `/api/participants/:id/listing-capacity`, `/api/readings`, `/api/wallets/*`, `/api/trades/*`, `/api/ledger/*`, `/api/disputes/*`, `/api/certificates/*`, and `/api/analytics/participants` enforce Bearer auth, active account checks (`403 ACCOUNT_INACTIVE`), and role/ownership scoping.

---

## Mathematical & Solar Simulation Model

All simulation parameters live in a single source of truth: [`backend/src/config/bdAssumptions.js`](backend/src/config/bdAssumptions.js).

| Parameter | Value / Rule | Status |
| :--- | :--- | :--- |
| Sample microgrid zones | `Mirpur (Dhaka)`, `Dhanmondi (Dhaka)`, `Agrabad (Chattogram)` | Fictional sample locations |
| Interconnections | 3 pairs, all `enabled: false` (`capacityKw`, `lossRate`) | Isolated by default |
| P2P price band | `৳4.63` – `৳17.35 / kWh` (configurable via tariff plans) | Demo assumption |
| Grid emission factor | `0.62 kg CO₂ / kWh` (pre-issued historical cert preserves `0.45`) | Demo assumption |
| Solar target | `~1,200 kWh / kWp / yr` average; `0 kWh` at night; monsoon (Jun–Sep), winter fog, summer temp derating (`0.94`), inverter efficiency (`0.96`), `floor3` cap at `ratedCapacityKw × intervalHours` | Simulation assumption |
| Battery model | `SOC_next = SOC + ((η_ch × E_ch - E_dis / η_dis) / C_battery) × 100` (`13.5 kWh`, `15–95%` SOC, `5 kW` max charge/discharge, `η = 0.95`) | Simulation assumption |
| Sellable surplus (Option A) | Rolling **7-day Dhaka window** of verified net surplus minus **all** unexpired open listings (prevents double-selling across window edges) + sold energy inside window | Simulated available surplus |
| Trade rounding | Integer paisa (`ROUND(qty_kWh × price_BDT × 100)`), e.g., `10.125 × ৳9.25 = ৳93.66` | Exact |
| Reversals | Immutable append-only `REVERSAL` row + atomic `REVERSAL_REFUND` / `REVERSAL_CLAWBACK` wallet rows; `energyDisposition: "delivered_not_restored"` | Exact |

---

## Portals & Routes

- **`/login`:** Resident Portal / Grid Operator choice, Email or User ID login, show/hide access code, rate-limit/session notices, `DEMO_MODE`-gated classroom demo picker.
- **Resident Portal (`/user/*`):**
  - `/user/dashboard` — Verified KPIs, `Street` microgrid visualization, **Local Microgrid Energy Balance** table (`kWh` sources vs sinks + battery SoC + reserved vs available surplus), smart meter & tariff cards, honest auto-sync indicator, manual reading submission, paginated history.
  - `/user/marketplace` — Filterable P2P market showing local vs other-microgrid listings (cross-zone blocked), tariff validation, Dhaka-time edit modal, `Idempotency-Key` safe atomic trade drawer.
  - `/user/ledger` — Immutable Energy Ledger, Wallet Statement (`BDT`), Unified Activity (no truncation caps), Raise Dispute modal.
  - `/user/disputes` — Track & withdraw open disputes (`open`, `under_review`, `resolved_reversed`, `dismissed`).
  - `/user/impact` — Verified generation, estimated CO₂ offset (`0.62 kg/kWh`), issued certificates, 30-day matched zone share.
- **Operator Console (`/admin/*`):**
  - `/admin/overview` — Grouped operational KPIs, **separate per-zone microgrid energy balances**, **interconnection boundaries table**, deep links into Operations tabs.
  - `/admin/verifications` — Unverified reading queue with approve / delete actions.
  - `/admin/operations` — `?tab=meters|maintenance|tariffs|certificates` (zone-filtered meter picker, last-active tariff guard, Dhaka-time non-overlapping carbon certificates disclosing `eligibleDisplacedGridKwh`).
  - `/admin/disputes` — Dismiss or atomically reverse disputed trades.
  - `/admin/ledger` — System-wide append-only ledger & reversal dialog.
  - `/admin/directory` — Zone status (`online` / `degraded` / `offline`), participant suspend/restore, Add user modal (shows generated `SG-XXXXXX` code once).
  - `/admin/analytics` — Dhaka-time `Daily` / `Weekly` / `Monthly` SVG charts and hashed participant aliases (`P-XXXXXX`).

---

## Database Contract (1 Login Table + 10 Domain Tables)

`participants` is the accounts/login table; the 10 counted domain tables are `microgrid_zones`, `meter_readings`, `energy_listings`, `energy_ledger`, `smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, and `carbon_certificates`.

See:
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md)
- [docs/MYSQL_HANDOFF_GUIDE.md](docs/MYSQL_HANDOFF_GUIDE.md)
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) *(5-minute CSE 384 walkthrough)*
- [DESIGN.md](DESIGN.md) & [PRODUCT.md](PRODUCT.md)
- [docs/TECHNICAL_AUDIT_REPORT.md](docs/TECHNICAL_AUDIT_REPORT.md) *(pre-redesign baseline audit)*

---

## Running Tests & Production Build

```powershell
# Backend (Vitest + Node analytics + repository contract suite)
cd backend
npm test
npm run test:contract

# Frontend (Vitest + Vite production build)
cd frontend
npm test
npm run build
```

All seeded trades strictly satisfy same-zone microgrid rules and reconcile every resident's wallet balance with opening balance plus wallet transactions.

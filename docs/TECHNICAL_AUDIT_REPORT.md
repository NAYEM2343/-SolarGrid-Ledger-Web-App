# SolarGrid Ledger — Complete Website Discovery & Technical Audit (Read-Only)

**Repository:** `https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App` (`c:\MAIN_DRIVE\B\solargrid-ledger`)
**Active branch & HEAD:** `main` at **`48545e9`** (clean working tree at audit time; no source code modified)
**Audit date:** 2026-12-30 (Dhaka time, UTC+06:00)
**Runtime checked:** Node.js `v26.13.1`, npm `11.20.0`
**Verification boundary:** Everything below was verified directly in source files and via non-destructive mock-mode tests/build. **Live MySQL 8.4 and Docker Compose execution were NOT run** (explicitly marked *Unverified* where applicable). `.env` secret files exist (`backend/.env`, `frontend/.env`) and were **NOT read**.

---

## Repository Metadata & Structure

- **Local branches (17):** `main`, `feat/phase-1-typography`, `feat/phase-2-bd-money-time`, `feat/phase-3-bd-solar-realism`, `db/schema-and-seed`, `feat/integration-tasks-10-16`, `feat/task-09-analytics-reporting`, `feat/dashboard`, `feat/marketplace`, `feat/frontend-app-shell`, `feat/frontend-redesign`, `ui/daylight-themes`, `backend/task-04-foundation`, `backend/task-05-mock-repositories`, `docs/task-00-architecture-plan`, `feat/task-02-specification`, `frontend/task-03-routes`.
- **Recent commits (`git log --oneline -6`):**
  - `48545e9` Phase 3 (Option A): enforce rolling 7-day Dhaka window for sellable surplus
  - `3f61851` Phase 3: Bangladesh solar realism (BD zones, 0.62 CO₂ factor, Dhaka solar physics, interval-exact ticks)
  - `cb3aa5d` Phase 2 fix: import credits formatter in UserShell
  - `2288bb3` Phase 2: switch currency to BDT taka (`৳`, `en-IN`) and display/group in `Asia/Dhaka`
  - `c0d80d6` Phase 1: standardize typography to `system-ui` stack (`400`/`600`, `>=13px`, `tabular-nums`)
  - `fa419a3` ADDED (future-date guard on carbon certificates, verification/CSS edits)
- **Top-level layout:** `backend/` (Express API, mock/MySQL repos, simulator, 20 test files), `frontend/` (React 18 + Vite SPA, 72 files in `src/`, 16 test files), `database/` (18 SQL/shell/md files for core 5 tables + coursework), `docs/` (19 documentation files prior to this report), `scripts/` (empty `.gitkeep`), `docker-compose.yml`, `DESIGN.md`, `PRODUCT.md`, `README.md`, `.gitignore`, `.impeccable/`.

---

## A. Executive Summary

**SolarGrid Ledger** is a university **CSE 384 Database Design Lab** full-stack web application modeling neighborhood rooftop solar generation/consumption, verified-only surplus calculations, server-quoted peer-to-peer (P2P) energy trading in simulated Bangladesh taka (`৳`, demo money), an append-only transaction ledger with reversals, disputes, maintenance logs, zone tariffs, smart meters, carbon certificates, and analytics.

- **Current state:** Strongly engineered **course-demo application** that runs out-of-the-box in **`DATA_SOURCE=mock`** mode with **all 11 tables (1 accounts + 10 domain)** working end-to-end and **385 passing automated tests** (`323` backend Vitest + `25` Node analytics + `37` frontend Vitest).
- **Primary structural gap:** **Mock vs MySQL parity** — only **5 of 11 tables** have SQL DDL (`microgrid_zones`, `participants`, `meter_readings`, `energy_listings`, `energy_ledger`), **6 expanded domain tables exist only in mock mode**, and several **Phase 2 & 3 updates** (BD zones, `0.62` CO₂ factor, `4.63–17.35` price band, `Asia/Dhaka` analytics bucketing, Option A 7-day surplus window) have **not yet been ported** into `database/`, `backend/src/repositories/mysql/`, or `mysqlReportingSource.js`.
- **Primary security gap:** **Course-demo identity only** — `GET /api/auth/accounts` exposes every account's email and `SG-XXXXXX` access code unauthenticated, `POST /api/auth/login` issues no token/session, and the API trusts the spoofable `X-Demo-Participant-Id` header. **It is NOT production-grade authentication.**
- **Primary functional/UI defects:** Concrete bugs exist in `Market.jsx` (Dhaka/UTC edit-expiry mismatch), `AnalyticsCharts.jsx` (weekly ticks truncated to `"2026-"`), `meters.routes.js` (`!updated` check too late), `wallets.routes.js` (`/activity` truncation), `session.jsx` (100-participant cap causes silent logout), `app.css` (`::selection` 1.59:1 contrast in Day mode & KPI media-query cascade bug), `mysqlReportingSource.js` (UTC vs Dhaka bucketing drops rows), `00_init.sh` (CRLF line endings + missing grants), and `05_coursework_privileges.sql` (`REVOKE` before `GRANT`).

---

## B. Technology Stack

| Layer | Technologies & Exact Versions | Actual Usage |
| --- | --- | --- |
| **Backend** (`backend/package.json`) | Node.js ES modules (`v26.13.1` tested), `express` `^4.21.1`, `mysql2` `^3.11.5`, `cors` `^2.8.5`, `dotenv` `^16.4.7`, `helmet` `^8.0.0`, `morgan` `^1.10.0` | REST API, parameterized raw SQL (no ORM), CORS, security headers, logging, env loading. All 6 runtime deps actively used. |
| **Backend tests** | `vitest` `^2.1.8`, `supertest` `^7.0.0`, built-in `node:test` | 18 Vitest suites (`323` tests) + 2 Node analytics suites (`25` tests). |
| **Frontend** (`frontend/package.json`) | `react` `^18.3.1`, `react-dom` `^18.3.1`, `react-router-dom` `^6.28.0`, `motion` `^12.0.0`, `vite` `^5.4.11`, `@vitejs/plugin-react` `^4.3.4` | Dual-portal SPA, client routing/guards, spring/layout motion (`CountUp`, `MagneticTabs`, SVG flow). All deps actively used. |
| **Frontend tests** | `vitest` `^2.1.8`, `@testing-library/react` `^16.1.0`, `@testing-library/jest-dom` `^6.6.3`, `jsdom` `^25.0.1` | 16 Vitest component/helper suites (`37` tests). |
| **Styling & Typography** | Plain CSS (`frontend/src/styles/app.css`), CSS custom properties, Day/Night themes | Single `system-ui` font stack (`400`/`600`), monospace strictly intended for access codes, `tabular-nums`, no UI component kit. |
| **Database** (`docker-compose.yml`, `database/`) | MySQL `8.4`, InnoDB, `utf8mb4` / `utf8mb4_0900_ai_ci`, `DATETIME(3)` UTC | Core 5 tables + 2 triggers + 3 views + 2 UDFs + 1 stored procedure. **Not run/verified live in this environment.** |

---

## C. Complete Feature Inventory

| Feature | Classification | Notes / Evidence |
| --- | --- | --- |
| Dual-portal routing (`/login`, `/user/*`, `/admin/*`) & legacy redirects | **Fully implemented** | `frontend/src/app/main.jsx:24-73`; no 404 page or React Error Boundary. |
| Day / Night theme switching & persistence (`localStorage['sg-theme']`) | **Fully implemented** | `frontend/src/components/common/ThemeSwitch.jsx`, `frontend/index.html:14-24`. Day `::selection` contrast defect (1.59:1). |
| Access-code login (`SG-XXXXXX`), quick-demo sign-in, header identity | **Partially implemented (demo-only)** | `backend/src/modules/auth/auth.routes.js`, `backend/src/middleware/demoIdentity.js`. No session token, no `DEMO_MODE` flag, exposes codes publicly. |
| Suspended account blocking (`isActive === false` → `403 ACCOUNT_INACTIVE`) | **Partially implemented** | Works in login, `demoIdentity.js`, mock trades; **missing** in `mysqlTradeRepository.js` `requireActor` & `sp_execute_trade`. |
| Microgrid zones list, summary & operator status updates | **Partially implemented** | Mock complete; MySQL `00_init.sh` & `05_coursework_privileges.sql` **missing `UPDATE` grant** on `microgrid_zones`; `toUtcRange` filters UTC not Dhaka. |
| Participant directory, create resident (`POST /api/participants`), suspend/restore | **Partially implemented** | Mock complete; frontend caps directory at **100** (`session.jsx:53`); MySQL **missing `INSERT` grant** on `participants`. |
| Meter reading submission, verification, deletion (unverified only) | **Fully implemented (core)** | Verified in mock & SQL repo code; MySQL live execution *Unverified*. `meterId` mock-only. |
| Automatic background smart-meter telemetry (BD seasonal physics, interval-exact) | **Fully implemented (mock) / Unverified (MySQL)** | `backend/src/simulator/simulator.service.js`, `backend/src/simulator/telemetryModel.js`. Disabled automatically in `NODE_ENV=test`. |
| P2P Marketplace browse/filter/sort/paginate, create/edit/cancel | **Partially implemented** | Mock works with bugs (`Market.jsx` edit-expiry UTC/Dhaka bug; Option A old-listing edge case). MySQL skips tariff check & 7-day window. |
| Server-quoted atomic P2P trading with `Idempotency-Key` replay | **Partially implemented** | Mock atomic (`mockTradeStore.js`). MySQL `sp_execute_trade` **unverified live**, omits `is_active`/role checks, omits `wallet_transactions`. |
| Append-only `energy_ledger` & operator `REVERSAL` | **Partially implemented** | Mock works (`AdminLedgerPage` type filter is page-local only). MySQL `listLedger` summary **fails to exclude reversed trades**. |
| `smart_meters` registry & DISTINCT inverter models | **Mock only / MySQL pending** | `operations: null` in MySQL (`repositories/index.js:67`) → `404`. `meters.routes.js` `!updated` bug. |
| `tariff_plans` management & listing price band enforcement | **Mock only / MySQL pending** | `4.63–17.35` BDT/kWh in mock seeds; `config.tariffLimits` unused; `404` in MySQL. |
| `wallet_transactions` statement & unified `/api/wallets/activity` | **Mock only / MySQL pending** | `/activity` silently caps at `1000`/`200` rows; `404` in MySQL. |
| `grid_maintenance_logs` (manual & auto-logged from zone/meter changes) | **Mock only / MySQL pending** | `404` in MySQL. |
| `trade_disputes` (raise, withdraw, dismiss, reverse-and-resolve) | **Mock only / MySQL pending** | Mobile `Ledger.jsx` hides Raise Dispute button; non-atomic resolve vs reverse; `404` in MySQL. |
| `carbon_certificates` (issue, overlap guard, future guard, `HAVING` summary) | **Mock only / MySQL pending** | Preserves historical `0.45` on seed certs; new certs use `0.62`. `404` in MySQL. |
| Analytics (`/energy`, `/trades`, `/activity`, `/zones`, `/participants`) | **Partially implemented / Broken weekly labels** | `AnalyticsCharts.jsx:20` truncates weekly labels to `"2026-"`. `mysqlReportingSource.js` has **UTC-vs-Dhaka bucketing bug**. |
| BDT taka (`৳`, `en-IN`) formatting & `Asia/Dhaka` display/bucketing | **Partially implemented** | Frontend + mock reporting updated; residual `"credits"` / `"SC"` field names, `toUtcRange`, `certificates.routes.js`, and MySQL remain. |
| Favicon & route-specific tab titles | **Planned / Missing** | No `<link rel="icon">` (`/favicon.ico` → 404); static `<title>SolarGrid Ledger</title>`. |
| Real authentication (signed tokens, rate limiting, `DEMO_MODE`) | **Planned / Not implemented** | No HMAC/JWT, no `DEMO_MODE`, no login rate limit. |
| `scripts/` folder, `src/features/dashboard/` | **Unused empty scaffold** | Only `.gitkeep` / empty subdirectories. |

---

## D. Frontend Page-by-Page Report

All 13 pages live under `frontend/src/features/`.

### Cross-Page Frontend Findings
- **Routes (`frontend/src/app/main.jsx:24-73`):** `/login`, `/user/{dashboard,marketplace,ledger,disputes,impact}`, `/admin/{overview,verifications,operations,disputes,ledger,directory,analytics}`, `/` (`SmartHomeRedirect`), legacy redirects (`/dashboard`, `/market`, `/marketplace`, `/ledger`, `/analytics`, `/analytics/reports`), and `*` catch-all redirect. No 404 page; no React Error Boundary.
- **`frontend/src/services/session.jsx`:**
  - Caps directory fetch at `limit: 100` (`lines 53, 128`), silently logging out any participant outside the first 100 rows.
  - `refreshSession` depends on `[actorId, portal]`, causing double-fetch on `login()` and an unnecessary fetch on `logout()`.
  - Suspended accounts silently clear session and redirect to `/login` with no banner explaining why.
  - Writes dead mirror key `localStorage['sg_actor_id']` (never read); exposes unused `setActorId`.
- **`frontend/src/services/liveApi.js`:**
  - `formatHealthStatus` returns `{ label: '', tone: 'ok' }` for `mock` mode (hides status chip, contradicting comment at line 176).
  - `fetchAllParticipantReadings` caps at `page <= 50` (`5,000` readings max).
  - Legacy misleading aliases still heavily imported (`credits`, `money`, `nowUtcInput`, `formatUtcDateTime`, `CREDITS_UNIT`).
  - No request timeout in `request()`.
- **Shared components:**
  - `UserShell.jsx` & `AdminShell.jsx` are ~95% duplicated; mobile hamburger menu lacks Escape/outside-click close and hides `ThemeSwitch`.
  - `ConfirmDialog.jsx` has `role="alertdialog"`, Escape, focus restore — missing **focus trap**; dead ternary at lines 35–36.
  - `MagneticTabs.jsx` lacks Left/Right arrow-key navigation, roving `tabIndex`, and `aria-controls`.
  - `BlurText.jsx` and `SpotlightCard.jsx` are pass-through stubs dropping `delay` / `spotlightColor` props.
  - `AppIcons.jsx` has 8 unused exports (`AlertTriangleIcon`, `SearchIcon`, `UsersIcon`, `GridIcon`, `PlayIcon`, `SquareIcon`, `RadioIcon`, `CloudSunIcon`).
  - `Street.jsx` overlaps houses at 6+ zones, tight `width="68"` pill for `"Degraded"`, hardcoded sky/night colors, duplicate Day/Night toggle beside header theme switch, dead clickable affordance when `onPick` omitted, exposes `data-testid` in prod markup.
- **CSS (`frontend/src/styles/app.css`):**
  - Day `::selection` contrast is **1.59:1** (`lines 81-82`).
  - `@media (max-width: 640px)` (`line 1058`) overrides `@media (max-width: 480px)` (`line 1022`), forcing **2-column KPIs** on phones `<=480px`.
  - Duplicate `.theme-switch` & `@media (max-width: 768px)` rules; `.btn-primary` overridden 3 times (Day-mode `.admin-frame .btn-primary` yellow contradicts blue operator accent).
  - `.mono` sets `var(--font)` (not monospace); `--font-mono` only applied via `.access-code`.
  - Scaled SVG text `< 13px`: `Street.jsx` (`9.75px` at 600px min-width), `TopologyPreview` & `AnalyticsCharts` (`12.07px` at 520px min-width).
  - 3 unused CSS vars (`--sky`, `--sky-bottom`, `--sky-top`), 12 unused classes, mojibake comment at line 769.

### Individual Pages (13)

1. **`/login` — `frontend/src/features/auth/LoginPage.jsx` (564 lines)**
   - **Purpose / Functions:** Dual-portal sign-in (`Resident Portal` / `Admin Console` tabs), email or User ID toggle, required `SG-XXXXXX` code, filterable quick-demo account list with one-click login, SVG `TopologyPreview`.
   - **Components / API:** `ThemeSwitch`, `BlurText`, `MagneticTabs`, `SpotlightCard`, internal `TopologyPreview`. Calls `GET /api/auth/accounts`, `POST /api/auth/login`.
   - **States / Responsive:** Loading/empty/error present; stacks single column `<=960px` (`auth` card first).
   - **Strengths:** Simulation disclaimer included; suspended residents disabled & badged; `busy` prevents double submit.
   - **Issues:** Publicly displays all emails & `SG-XXXXXX` codes incl. operator; `bootError` hidden on `/login`; `TopologyPreview` always shows green `"Dhaka time synced"` even offline and overflows/overlaps at 4–6+ zones; portal tab doesn't restrict which role can log in; no `<header>`/`.skip-link`; `className="mono"` isn't monospace; `"GRID OPERATOR"` all-caps; role chips lack `aria-pressed`; dead `delay`/`spotlightColor` props; failed `authAccounts()` also prints `"No resident accounts match this filter."`.

2. **`/user/dashboard` — `frontend/src/features/user/UserDashboardPage.jsx` (603 lines)**
   - **Purpose / Functions:** Resident home with verified KPIs (all verified readings via `fetchAllParticipantReadings`), interactive `Street` microgrid SVG, assigned meter & active zone tariff cards, manual reading submission (Dhaka time input → UTC ISO), paginated reading history (`PAGE_SIZE=10`), unverified delete via `ConfirmDialog`. Polls table + simulator status every 15s.
   - **API:** `GET /api/zones/summary`, `GET /api/readings` (overview + table), `GET /api/meters`, `GET /api/tariffs`, `GET /api/simulator/status`, `POST /api/readings`, `DELETE /api/readings/:id`.
   - **Issues:** Always shows `"Smart Meter · Auto-Syncing"` even if offline/stopped (`lines 271-274`); initial load error renders fake `0.0 kWh`/`0.0 kg` KPIs; `myMeter`/`myTariff` errors swallowed; `latest = verifiedReadings[0]?.recordedAt` assumes sort order; table sort toggle sorts current 10-row page only; KPI uses hardcoded `CO2_FACTOR_KG_PER_KWH` (`0.62`) while tariff card displays dynamic `myTariff.co2FactorKgPerKwh`; own zone can't be deselected on `Street`; delete errors render far away inside submission form; 15s poll lacks overlap guard / `AbortController` and doesn't refresh KPIs; missing `BD_SIMULATION_DISCLAIMER`.

3. **`/user/marketplace` — `frontend/src/features/marketplace/pages/Market.jsx` (883 lines)**
   - **Purpose / Functions:** P2P marketplace with status tabs, 7 filter/sort controls, `PAGE_SIZE=9` card grid, debounced (180ms) slide-up atomic Trade Preview drawer with retry-safe `Idempotency-Key`, prosumer Publish Surplus form (with `ConfirmDialog`), Edit Listing modal, Cancel listing (`ConfirmDialog`).
   - **API:** `GET /api/tariffs`, `GET /api/listings`, `POST /api/trades/quote`, `POST /api/trades`, `POST /api/listings`, `PATCH /api/listings/:id`, `PATCH /api/listings/:id/cancel`.
   - **Strengths:** Retry-safe `Idempotency-Key`; honest `"Server N/A"` fallback for MySQL mode quotes; `step="0.001"` precision; BD disclaimer & taka formatting.
   - **Issues:** **MAJOR timezone bug** — `openEditModal` slices raw UTC ISO, labels field `"Expires At (Dhaka time)"`, then `submitEdit` appends `:00Z` (6-hour mismatch, `lines 268,285,818`). Client price check uses `0.01..1000` while error message claims `৳4.63–৳17.35` (`lines 223-224,280-281`). No debounce/`AbortController` on filter inputs; `capacity === null` renders `0.000 kWh`; Edit modal & Trade Drawer lack Escape/focus trap/restore; Publish/Cancel errors close dialog and render at top of page; `<h3>` without preceding `<h2>`; `.charge-fill` uses linear-gradient & animates `height`.

4. **`/user/ledger` — `frontend/src/features/ledger/pages/Ledger.jsx` (432 lines)**
   - **Purpose / Functions:** Immutable resident history with 3 tabs (`Energy Ledger`, `Wallet Statement`, `Unified Activity`), `PAGE_SIZE=20` pagination, trading KPIs, Raise Dispute modal on unreversed `P2P_TRADE` rows.
   - **API:** `GET /api/ledger`, `GET /api/wallets/transactions`, `GET /api/wallets/activity`, `POST /api/disputes`.
   - **Issues:** **MAJOR mobile bug** — mobile cards (`lines 350-383`) **omit the `"Raise Dispute"` button**, zone, Buy/Sell badge, and `+`/`-` prefixes (mobile users cannot raise disputes!). **MAJOR modal error bug** — dispute errors call `setErr(...)`, which renders *behind* the modal backdrop (`line 182`). Modal lacks Escape/`aria-labelledby`/focus trap. Stale rows persist across tab switch/error; raw DB table names (`wallet_transactions`, `energy_ledger ∪ wallet_transactions`) & enum badges shown.

5. **`/user/disputes` — `frontend/src/features/user/UserDisputesPage.jsx` (208 lines)**
   - **Purpose / Functions:** View resident/counterparty disputes; withdraw own `open` disputes via `ConfirmDialog`.
   - **API:** `GET /api/disputes`, `DELETE /api/disputes/:id`.
   - **Issues:** Missing `'under_review'` filter tab despite mapping it in `STATUS_TONE`/`STATUS_LABEL`; no pagination; missing `.table-scroll-hint`; withdraw button lacks dispute-ID `aria-label`; confirm details omit `reason`.

6. **`/user/impact` — `frontend/src/features/user/UserImpactPage.jsx` (242 lines)**
   - **Purpose / Functions:** Verified generation, estimated CO₂ offset, issued `carbon_certificates`, zone bar chart, 30-day neighborhood snapshot table.
   - **API:** `fetchAllParticipantReadings`, `GET /api/analytics/zones`, `GET /api/certificates`.
   - **Issues:** **MAJOR math bug** (`lines 54-58`) — `sharePct = (myGen / gridGen) * 100` divides **lifetime** `myGen` by **30-day** `gridGen` (can exceed `100%`!). *(Earlier Phase 0 apparent mismatch between Dashboard and Impact `myGen` totals is explained by `CountUp` spring animation being read mid-flight.)* Hardcoded `0.62` vs cert `c.co2FactorKgPerKwh`; `api.certificates` errors silently swallowed; `display: grid` (`className="empty-state"`) placed directly on `<td colSpan="5">`; `whileInView` bars violate `DESIGN.md`; cert dates slice raw UTC; `0` frontend unit tests.

7. **`/admin/overview` — `frontend/src/features/admin/AdminOverviewPage.jsx` (298 lines)**
   - **Purpose / Functions:** Operator command center — 4 grouped KPI panels + 4 ops KPI cards + `Street` + quick links; polls every 15s.
   - **API:** `GET /api/admin/overview`, `GET /api/zones/summary`, `GET /api/simulator/status`.
   - **Issues:** `"Manage meters"`, `"View logs"`, `"Issue certificates"` all route to `/admin/operations` with no tab param (always lands on Smart Meters); `Street` has no `onPick` yet stays focusable/clickable; mid-session polling errors silently ignored; `onlineZones === 0` shows `'warn'` not `'err'`.

8. **`/admin/verifications` — `frontend/src/features/admin/AdminVerificationsPage.jsx` (323 lines)**
   - **Purpose / Functions:** Unverified reading queue (`PAGE_SIZE=20`), optional 5s auto-refresh, zone filter, page-local search & sort, Approve & Verify, confirmed Reject/Delete.
   - **API:** `GET /api/readings`, `GET /api/simulator/status`, `PATCH /api/readings/:id/verify`, `DELETE /api/readings/:id`.
   - **Issues:** **Mobile column bug** (`app.css:1068`) hides `ID` and **`Recorded (Dhaka time)`** on `<=640px` phones; error state falsely renders `"Queue is clear"` underneath; sort dropdown lacks `"(this page)"` label; deleting last row on page >1 doesn't clamp page; global `busyId !== null` in `ConfirmDialog`; 5s auto-refresh lacks overlap guard.

9. **`/admin/operations` — `frontend/src/features/admin/AdminOperationsPage.jsx` (759 lines)**
   - **Purpose / Functions:** 4 tabs — Smart Meters (DISTINCT inverter model filter, status switch auto-logs maintenance), Maintenance Logs (create/resolve), Tariff Plans (edit), Carbon Certificates (issue, `HAVING` summary, list).
   - **API:** `GET /api/meters`, `GET /api/meters/models`, `PATCH /api/meters/:id/status`, `GET /api/tariffs`, `PATCH /api/tariffs/:id`, `GET /api/maintenance`, `POST /api/maintenance`, `PATCH /api/maintenance/:id/resolve`, `GET /api/certificates`, `GET /api/certificates/summary`, `POST /api/certificates/issue`.
   - **Issues:** Changing *any* single filter (incl. typing `minOffsetKg` without debounce) refetches **all 6 endpoints**; cross-tab filter leak (Log Maintenance modal dropdown uses filtered `meters` list); no loading state on `tariffs`/`certificates` tabs; modal errors render behind backdrop; modals lack Escape/focus trap/`disabled={busy}` on close; hardcoded cert defaults (`2026-12-01..15`, participant `1`); UTC slice labeled Dhaka time; `display: grid` on `<td>`; SQL jargon (`DISTINCT`, `GROUP BY … HAVING`); missing `.table-scroll-hint`.

10. **`/admin/disputes` — `frontend/src/features/admin/AdminDisputesPage.jsx` (290 lines)**
    - **Purpose / Functions:** Operator dispute queue with status/zone filters and dismiss or atomic reverse-and-resolve modal.
    - **API:** `GET /api/disputes`, `PATCH /api/disputes/:id/resolve`.
    - **Issues:** Modal errors render behind backdrop; modal lacks Escape/`aria-labelledby`/focus trap; missing `'under_review'` tab; raw snake_case status badges (`resolved_reversed`); empty state shown on error; no pagination; missing `.table-scroll-hint`.

11. **`/admin/ledger` — `frontend/src/features/admin/AdminLedgerPage.jsx` (325 lines)**
    - **Purpose / Functions:** System-wide append-only ledger (`PAGE_SIZE=20`) with operator Append-Only Reversal modal.
    - **API:** `GET /api/ledger`, `POST /api/ledger/:id/reverse`.
    - **Issues:** **MAJOR filter/pagination bug** — `ALL`/`P2P_TRADE`/`REVERSAL` filter is client-side on the current 20-row page only (never passed to API; `Pager` stays unfiltered); modal errors render behind backdrop; modal lacks Escape/focus trap; mobile card style/copy differs from desktop; raw ALL_CAPS enum badges.

12. **`/admin/directory` — `frontend/src/features/admin/AdminDirectoryPage.jsx` (702 lines)**
    - **Purpose / Functions:** Zone status switches, participant directory with access codes, Suspend/Restore confirms, `Add user` modal with post-creation credentials card.
    - **API:** `GET /api/auth/accounts`, `POST /api/participants`, `PATCH /api/zones/:id/status`, `PATCH /api/participants/:id/status`.
    - **Strengths:** Best modal in repo (`submittingRef` guard, Escape, ARIA labels/invalid, focus open & restore, inline 409 error mapping).
    - **Issues:** 100-participant session cap & no `<Pager />`; no loading states on either table; `display: grid` on `<td>`; search matches `name` only; clipboard errors swallowed; `<code>` tags lack `.access-code`; switching zone to `online` skips busy guard & confirm; `loadAccessCodes` error swallowed.

13. **`/admin/analytics` — `frontend/src/features/analytics/pages/Analytics.jsx` (327 lines) + `components/AnalyticsCharts.jsx` (186 lines)**
    - **Purpose / Functions:** Time-series energy & trade SVG charts (`Daily`/`Weekly`/`Monthly`), trade status breakdown bars, zone comparison table, hashed alias participant ranking.
    - **API:** `GET /api/analytics/{energy,trades,zones,participants,activity}`.
    - **Issues:** **CRITICAL weekly X-axis bug** (`AnalyticsCharts.jsx:20`: `"Week of 2026-12-14".slice(8, 13)` → `"2026-"` on every tick!); initial error leaves Trade Status Breakdown stuck at `"Loading…"` forever; no `AbortController` or `from > to` validation; `min-width: 520px` triggers horizontal scroll inside desktop 2-col cards (1025–1180px) & scales `13px` SVG text down to `12.07px`; `display: grid` on `<td>`; `whileInView` bars violate `DESIGN.md`; `<title>` tooltips unusable on touch/keyboard.

---

## E. Backend Architecture Report

### Boot, Middleware & Shutdown
- **Entry:** `backend/src/server.js` loads `dotenv`, calls `loadConfig()` (`config/env.js`), wires repos via `createRepositories()` (`repositories/index.js` — `mock` creates all 1+10 tables; `mysql` creates 5 core tables and sets **`operations: null`**), pings DB if `mysql`, creates Express app (`app.js`), listens, and starts automatic telemetry feed (unless `NODE_ENV=test` or disabled).
- **Middleware chain (`app.js:57-245`):** `helmet()` → `cors()` (restricted origin, allows `Content-Type`, `x-demo-participant-id`, `Idempotency-Key`, exposes `Idempotency-Replayed`) → `morgan('dev')` (non-test) → `express.json({ limit: '10kb' })` → health routes → module routers → `notFoundHandler` → `createErrorHandler`.
- **Shutdown (`server.js:52-59`):** stops simulator, calls `server.close()` *(not awaited, no connection drain timeout)*, ends DB pool if present, `process.exit(0)`.

### Complete API Inventory (52 Routes)

| Method | Endpoint | Purpose | Access Role / Auth | Implementation Status |
| --- | --- | --- | --- | --- |
| GET | `/health` | Process liveness | Public | Both |
| GET | `/health/ready` | Readiness & DB ping | Public | Both |
| GET | `/api/auth/accounts` | Accounts grouped `{users, admins}` **incl. emails & `accessCode`** | Public (none) | Both |
| POST | `/api/auth/login` | Validate identifier + `accessCode` (no token issued) | Public (none) | Both |
| GET | `/api/admin/overview` | 13 platform KPIs | `operator` | Both (**4 ops KPIs hardcoded `0` in MySQL**) |
| GET | `/api/zones` | List zones | Public (none) | Both |
| GET | `/api/zones/summary` | Aggregated readings by zone (`toUtcRange`) | Public (none) | Both (MySQL fast-path omits min/max times) |
| PATCH | `/api/zones/:id/status` | Change zone `gridStatus` | `operator` | Both (auto-log mock-only; **missing MySQL `UPDATE` grant**) |
| GET | `/api/participants` | List/paginate participants (exposes balances; omits email/code) | Public (none) | Both |
| GET | `/api/participants/:id/listing-capacity` | Verified surplus, committed, available kWh | Public (none) | Both (**divergent:** mock 7-day Dhaka vs MySQL lifetime) |
| POST | `/api/participants` | Create active resident (0 balance) + return `accessCode` | `operator` | Both (**missing MySQL `INSERT` grant**) |
| PATCH | `/api/participants/:id/status` | Suspend/restore non-operator | `operator` | Both |
| GET | `/api/readings` | List/filter/paginate readings | Public (none) | Both (`meterId` mock-only) |
| POST | `/api/readings` | Submit unverified reading | `identity.required` (self or operator) | Both (`meterId` mock-only) |
| PATCH | `/api/readings/:id/verify` | Verify reading | `operator` (service check) | Both (MySQL lacks `affectedRows` guard) |
| DELETE | `/api/readings/:id` | Delete unverified reading | Owner or `operator` | Both |
| GET | `/api/listings` | Browse/filter/sort/paginate listings | `identity.optional` | Both |
| GET | `/api/listings/:id` | Single listing + server `actions` | `identity.optional` | Both |
| POST | `/api/listings` | Create open listing | `prosumer` only | Both (**MySQL skips tariff & 7-day window**) |
| PATCH | `/api/listings/:id` | Edit open listing | Seller only | Both (**MySQL skips tariff & 7-day window**) |
| PATCH | `/api/listings/:id/cancel` | Cancel open listing | Seller only | Both |
| POST | `/api/trades/quote` | Server-calculated indicative quote | Non-operator actor | Both (MySQL omits 3 fields & seller `isActive`) |
| POST | `/api/trades` | Execute atomic trade (`Idempotency-Key`) | Non-operator actor | Both (MySQL via `sp_execute_trade`; no wallet_tx) |
| POST | `/api/trades/execute` | Alias of `POST /api/trades` | Non-operator actor | Both |
| GET | `/api/trades` | List trades (scoped) | Buyer/seller/`operator` | Both (mock `status` stays `'completed'` after reversal) |
| GET | `/api/trades/:tradeId` | Single trade | Buyer/seller/`operator` | Both |
| POST | `/api/trades/:tradeId/reverse` | Append-only reversal | `operator` | Both (no wallet_tx in MySQL) |
| GET | `/api/ledger` | Paginated ledger + summary | Buyer/seller/`operator` | Both (**MySQL summary includes reversed trades!**) |
| POST | `/api/ledger/:entryId/reverse` | Append-only reversal | `operator` | Both (no wallet_tx in MySQL) |
| GET | `/api/simulator/status` | Read-only auto-telemetry status | Any active role | Both |
| GET | `/api/meters/models` | `DISTINCT` inverter models | Any active role | **Mock only (404 in MySQL)** |
| GET | `/api/meters` | List smart meters (scoped) | Resident (self/zone) / `operator` | **Mock only (404 in MySQL)** |
| PATCH | `/api/meters/:id/status` | Change meter status + auto log | `operator` | **Mock only (404 in MySQL)** (`!updated` bug) |
| GET | `/api/tariffs` | List tariff plans | Any active role | **Mock only (404 in MySQL)** |
| PATCH | `/api/tariffs/:id` | Update tariff plan | `operator` | **Mock only (404 in MySQL)** |
| GET | `/api/wallets/transactions` | Paginated wallet transactions | Resident (self) / `operator` | **Mock only (404 in MySQL)** |
| GET | `/api/wallets/activity` | Merged wallet + ledger feed | Resident (self) / `operator` | **Mock only (404 in MySQL)** (truncates 1000/200) |
| GET | `/api/maintenance` | List maintenance logs | Any active role (cross-zone!) | **Mock only (404 in MySQL)** |
| POST | `/api/maintenance` | Create maintenance log | `operator` | **Mock only (404 in MySQL)** |
| PATCH | `/api/maintenance/:id/resolve` | Resolve maintenance log | `operator` | **Mock only (404 in MySQL)** |
| GET | `/api/disputes` | List disputes (enriched) | Resident (own/party) / `operator` | **Mock only (404 in MySQL)** |
| POST | `/api/disputes` | Raise dispute on `P2P_TRADE` | Buyer/seller (not operator) | **Mock only (404 in MySQL)** |
| DELETE | `/api/disputes/:id` | Withdraw own open dispute | `raisedBy === actor.id` | **Mock only (404 in MySQL)** |
| PATCH | `/api/disputes/:id/resolve` | Dismiss or reverse+resolve | `operator` | **Mock only (404 in MySQL)** (non-atomic) |
| GET | `/api/certificates/summary` | Zone CO₂ cert summary (`HAVING`) | Any active role (cross-zone!) | **Mock only (404 in MySQL)** |
| GET | `/api/certificates` | List issued CO₂ certificates | Resident (self) / `operator` | **Mock only (404 in MySQL)** |
| POST | `/api/certificates/issue` | Issue CO₂ certificate | `operator` | **Mock only (404 in MySQL)** |
| GET | `/api/analytics/energy` | Verified gen/con/surplus series | `identity.optional` (public!) | Both (**MySQL buckets in UTC!**) |
| GET | `/api/analytics/trades` | Completed trades series | `identity.optional` (public!) | Both (**MySQL buckets in UTC!**) |
| GET | `/api/analytics/activity` | Listing & trade status summary | `identity.optional` (public!) | Both (**MySQL buckets in UTC!**) |
| GET | `/api/analytics/zones` | Zone comparison | `identity.optional` (public!) | Both |
| GET | `/api/analytics/participants` | Hashed alias ranking | `identity.required` (`app.js:229`) | Both |

*(Manual simulator write endpoints `/start`, `/stop`, `/tick`, `/generate-self` were removed; `generateForParticipant` in `simulator.service.js:345` is dead code with no HTTP route.)*

---

## F. Database Report (1 Login Table + 10 Counted Domain Tables)

### Table Status
- **Implemented in `database/tables/01_create_tables.sql` (5 tables — 9 `RESTRICT/RESTRICT` FKs, 5 non-PK `UNIQUE`, 23 `CHECK`, 13 secondary indexes):**
  1. `microgrid_zones` (Domain #1) — PK `id`, `UQ name`, `CHECK capacity_kw > 0`.
  2. `participants` (Login/Accounts table, not counted in 10) — PK `id`, `FK zone_id`, `UQ email`, 3 CHECKs (non-neg balances, `is_active IN (0,1)`, operator wallet = 0).
  3. `meter_readings` (Domain #2) — PK `id`, `UQ (participant_id, recorded_at)`, 2 FKs (`participant_id`, `verified_by`), 4 CHECKs. **Missing `meter_id` FK** vs blueprint/mock.
  4. `energy_listings` (Domain #3) — PK `id`, `FK seller_id`, 7 CHECKs (`price` **`0.01..1000`**, `quantity` `0.001..100000`, `remaining`, status/stock invariants, `cancelled_at`, `expiry`).
  5. `energy_ledger` (Domain #4, append-only) — PK `id`, 5 FKs (`listing_id`, `buyer_id`, `seller_id`, `zone_id`, `reverses_ledger_id`), 2 UQs (`(buyer_id, idempotency_key)` `ascii_bin`, `reverses_ledger_id`), 8 CHECKs (no self-trade, `total_amount = ROUND(qty * price, 2)`, key regex, reversal links).
- **Blueprint / Docs Only — NO SQL DDL (6 tables):**
  - `smart_meters` (#5), `tariff_plans` (#6), `wallet_transactions` (#7, incl. missing immutability triggers), `grid_maintenance_logs` (#8), `trade_disputes` (#9), `carbon_certificates` (#10 — blueprint `UNIQUE (participant_id, period_start, period_end)` only blocks exact matches, whereas mock enforces **period overlap**).

### Programmable SQL Objects & Actual Backend Wiring
- **Triggers (2, active DB defense-in-depth):** `trg_energy_ledger_block_update`, `trg_energy_ledger_block_delete` (`02_ledger_immutability_triggers.sql`). Note: `TRUNCATE`/`DROP` bypass triggers (mitigated by grants).
- **Views (3, all called by backend):**
  1. `vw_zone_verified_energy_summary` — **hardcodes CO₂ `0.45`** (`01_views.sql:25`); redundantly joined by `mysqlReportingSource.js:373` only for `zone_name`.
  2. `vw_marketplace_active_listings` — called by `mysqlMarketplaceRepository.js` & `admin.routes.js`.
  3. `vw_energy_ledger_enriched` — called by `mysqlTradeRepository.js`, `mysqlReportingSource.js`, `admin.routes.js`.
- **UDFs (2, both called by backend):**
  1. `fn_participant_verified_surplus_kwh` — **lifetime** surplus only (ignores Option A 7-day Dhaka window!).
  2. `fn_effective_listing_status` — **bug:** declared `DETERMINISTIC` (`02_functions_and_procedures.sql:47`) despite calling `UTC_TIMESTAMP(3)`! Non-sargable in `WHERE`.
- **Stored Procedure (1, called by backend):** `sp_execute_trade` (called at `mysqlTradeRepository.js:241`; outdated comment claims it's only coursework evidence). **Defects:** misses `is_active = 1` checks for buyer/seller, misses seller `role = 'prosumer'` check, emits a bare result set at line 121 (`SELECT id ... FOR UPDATE` without `INTO`), skips `ROW_COUNT()` check, writes no `wallet_transactions`.
- **Scheduled Events:** None.
- **Privileges & `00_init.sh` defects:**
  - `database/docker-init/00_init.sh` has **CRLF (`\r\n`)** line endings (can break Linux `mysql:8.4` container init — *Unverified live*), silently skips missing SQL files, and passes root password on CLI.
  - Both `00_init.sh` and `05_coursework_privileges.sql` **omit `UPDATE` on `microgrid_zones`** and **`INSERT` on `participants`** (breaks zone updates & Add User in MySQL with error 1142).
  - `05_coursework_privileges.sql:41` runs **`REVOKE UPDATE, DELETE ON energy_ledger`** without ever having granted them (expected MySQL error 1147 — *Unverified live*).
  - All 5 SQL scripts hardcode `USE solargrid_ledger;`, breaking if `DB_NAME` is customized.

### SQL Seed vs Mock Seed Drift
- Zones: SQL has `Riverside/Hillcrest/Lakeside Cluster` vs Mock `Mirpur (Dhaka)/Dhanmondi (Dhaka)/Agrabad (Chattogram)`.
- Listings: SQL has IDs `1,3,4,5,8` at `40/60/80/35/25` kWh (fixed dates) vs Mock resized `5/20/15/18/10` kWh (relative dates, Option A).
- Tariff/CO₂/Currency: SQL has no tariff table, `CHECK` `0.01..1000`, `0.45` CO₂, `"credits"`/`SC`; Mock has `4.63..17.35` BDT/kWh, `0.62` CO₂ (preserving `0.45` on pre-issued certs), `BDT`/`৳`.
- Participants (IDs 1–10), readings (252 rows, `mulberry32(20261219)`), and trades (IDs 1–4) **match** numerically.
- `database/member_contributions/` has 5 core 1-table files (vs `docs/TEAM_DATABASE_CONTRIBUTIONS.md` assigning 2 tables each); `member3` comment claims subquery `IN` (absent) and `member5` says `EXISTS` (uses `NOT EXISTS`).

### MySQL Verification Requirement
- *Unverified (requires running MySQL 8.4):* Docker init with CRLF `00_init.sh`, `fn_effective_listing_status` binlog `DETERMINISTIC` check, `sp_execute_trade` bare `SELECT` + `mysql2` OUT-param reading, `05_coursework_privileges.sql` `REVOKE` error 1147, trigger `SIGNAL 45000` firing, and `mysqlReportingSource.js` live SQL aggregation.

---

## G. Authentication & Security Report

> **Honest posture:** All identity mechanisms are **course-demo controls only**, NOT production authentication.

- **Critical — Public exposure of credentials:** `GET /api/auth/accounts` (`backend/src/modules/auth/auth.routes.js:30-42`) returns every user AND the operator with `email` and computed `SG-XXXXXX` `accessCode` unauthenticated. `LoginPage.jsx` displays them and allows one-click operator sign-in.
- **Critical — Spoofable header identity:** `POST /api/auth/login` issues **no signed token/cookie**. Browser stores `{ actorId, portal }` in `localStorage['sg_session']`. Backend blindly trusts `X-Demo-Participant-Id` (`backend/src/middleware/demoIdentity.js:11-47`); anyone can send `X-Demo-Participant-Id: 10` to become Operator.
- **High — Weak access-code derivation & unvalidated salt:** `accessCode.js` derives 30-bit `SG-XXXXXX` deterministically from `SHA-256("${salt}:${id}:${email}")`. `ACCESS_CODE_SALT` is **not** read/validated in `config/env.js` and defaults differently (`'solargrid-demo-entry'` vs `.env.example` `'change-me-demo-salt'`).
- **High — Missing auth on read routes:** `/api/participants` (exposes balances), `/api/participants/:id/listing-capacity`, `/api/readings` (all residents' energy/battery data), `/api/zones/summary`, `/api/analytics/{energy,trades,activity,zones}` require **no authentication**. `/api/maintenance`, `/api/certificates/summary`, `/api/tariffs` expose cross-zone data to any resident.
- **High — No rate limiting:** Zero throttling on `/api/auth/login`, `/api/trades`, `/api/readings`.
- **High — Non-prod operator fallback in reporting router:** `defaultViewerResolver` (`reporting.routes.js:15-19`) defaults anonymous requests to `role: 'operator'` outside `NODE_ENV=production` (currently mitigated on `/api/analytics/participants` by `app.js:229`, but fragile if reused).
- **Good security practices present:** `helmet()`, strict `CORS_ORIGIN`, `10kb` JSON body cap, `timingSafeEqual` for access-code comparison, parameterized SQL (`?`) throughout all MySQL repos + allowlisted `ORDER BY`, server-derived prices/totals/identities/zones, wallet balance manipulation blocked on `POST /api/participants`, `Idempotency-Key` replay protection, immutable ledger triggers + `energy_ledger` lacking `UPDATE`/`DELETE` grants, generic 500 error masking (note `/health/ready` leaks raw DB error code on 503).
- **Dependency vulnerabilities (`npm audit`):** Backend `6` (`3` moderate, `3` critical); Frontend `10` (`4` moderate, `3` high, `3` critical).

---

## H. Business Logic & Data Consistency Report

1. **Dashboard vs Impact totals (`UserDashboardPage.jsx` vs `UserImpactPage.jsx`):** Both sum `fetchAllParticipantReadings(actorId, { status: 'verified' })` × `CO2_FACTOR_KG_PER_KWH (0.62)`. Apparent mismatch on navigation is explained by `CountUp` spring animation; **however**, `UserImpactPage.jsx:54-58` **genuinely miscalculates `sharePct`** by dividing **lifetime** `myGen` by **30-day** `gridGen` (can exceed `100%`).
2. **Option A 7-day Dhaka surplus window inconsistencies:**
   - **Mock double-commit edge case (`mockMarketplaceRepository.js:158`):** Skips committed listings whose `createdAt < sinceMs`. Because `MAX_EXPIRY_DAYS = 30`, an open unexpired listing created 8–30 days ago drops out of `committedKwh`, letting sellers double-commit energy backed by recent surplus.
   - **Live demo clock consequence:** `seedData.js` stops verified readings on `2026-12-15`, so on wall clock `2026-12-30` every prosumer legitimately has `0.000 kWh` sellable surplus until fresh readings are verified.
   - **MySQL parity gap:** `mysqlEnergyRepository.sumVerifiedSurplusKwh` and `mysqlMarketplaceRepository.getListingCapacity` ignore `sinceMs`/`windowDays` and return **lifetime** surplus via `fn_participant_verified_surplus_kwh`.
3. **Price limits split across 6 places:** `bdAssumptions.js` (`4.63–17.35`), `env.js` (`config.tariffLimits`, **completely unused**; latent `min > max` bug if only min env var > `17.35`), `shared/constants.js` (`0.01–1000`, `'credits'`), `tariffs.routes.js` (`0.01–1000`), `Market.jsx` (checks `0.01–1000`, message says `৳4.63–৳17.35`), MySQL (no tariff check at all).
4. **Timezone inconsistencies:** `reporting.dates.js` & `reporting.query.js` & frontend use `Asia/Dhaka`, **but** `mysqlReportingSource.js` buckets in **UTC** (dropping `18:00–23:59Z` boundary rows, i.e., **every seeded daily reading**!), `toUtcRange` (`shared/validation.js:98`) filters `/api/readings` & `/api/zones/summary` in UTC, `certificates.routes.js:101-109,147` checks UTC dates (allows later same-day future timestamps), and `Market.jsx:268,285,818` slices/saves UTC while labeling `"Dhaka time"`.
5. **Reversal & trade parity:** Mock `trades` stay `status: 'completed'` forever after reversal (MySQL returns `'reversed'`). MySQL `listLedger()` summary **fails to exclude reversed trades** (`mysqlTradeRepository.js:391-401`). Neither mode restores listing `remainingKwh` or reopens `filled` listings on reversal. MySQL `quote()` omits `remainingAfterKwh`, `buyerBalance`, `projectedBalance`.
6. **Wallet activity truncation & sign bug (`wallets.routes.js:67-134`):** Hardcoded `limit: 1000` (wallet) and `limit: 200` (ledger) silently drop older rows and skew `meta.total`; ledger entries always show positive amounts even for `REVERSAL`.
7. **Other verified logic bugs:** `meters.routes.js:104-119` dereferences `updated` before `if (!updated)`; `disputes.routes.js:206-231` resolve+reverse is non-atomic (concurrent operators can overwrite `resolutionNote`); `simulator.service.js:280` drops `recordedAt` when `body.solarHour` is passed (losing monsoon/winter fog); `telemetryModel.js:205` `round3` can exceed `ratedKw * intervalHours` by `0.0005 kWh`; `telemetryModel.js:124-125` battery ripple (`±0.4%`) overwhelms 30s net charge (`~±0.11%`); `simulator.service.js:271 vs 165` computes `initialCandidateMs` twice.
8. **Precision:** Mock arithmetic uses integer milli-kWh and integer paisa (`toPaisa`, `valueOf`); MySQL uses `DECIMAL` with `decimalNumbers: false` (except `mysqlTradeRepository.js:507` compares reversal seller balance via JS `Number()` float!).

---

## I. Bangladesh Localization Report

| Category | Item | Source / Basis |
| --- | --- | --- |
| **Official facts** | `Asia/Dhaka` (`UTC+06:00`, permanent, no DST) | Timezone standard (`BD_TIME_ZONE`, `BD_UTC_OFFSET_MS`). |
| **Hardcoded demo assumptions** (`bdAssumptions.js`) | `BDT` (`৳`, `en-IN` grouping, `paisa`, demo money); price band `৳4.63–৳17.35/kWh`; CO₂ factor `0.62 kg/kWh` (vs historical `0.45` on pre-issued certs); `7-day` Dhaka surplus window; solar yield `1,200 kWh/kWp/yr` target; monsoon `0.62` (Jun–Sep); winter fog `0.55` (Dec–Jan, `05:00–09:30`); peak ratio `0.78`; `utilityFeedInRate` (`5.50/5.25/5.00`) | Placeholder academic simulation parameters — **NOT official BERC, BPDB, DESCO, DPDC, or SREDA data**. |
| **Fictional sample data** | Zones `Mirpur (Dhaka)`, `Dhanmondi (Dhaka)`, `Agrabad (Chattogram)` (each marked `(sample location)`); 10 participants, readings, listings, trades, maintenance logs, disputes, certificates | Deterministic fictional course data. |
| **External utility integrations** | **NONE** | Zero external energy/weather/utility/payment APIs exist. Disclaimed on `LoginPage` & `Market` (missing on `UserDashboardPage` & `UserImpactPage`). |
| **Remaining legacy / non-BD values** | `database/seed/01_seed_demo_data.sql` & `queries/*.sql` (`Riverside/Hillcrest/Lakeside`, `0.45`, `credits`); `seedOperations.js:53-61,193` (`SM-RIV-*`, `SM-HIL-*`, `SM-LAK-*` meter serials); `reporting.mockSource.js` (`Riverside`, `0.10–0.18`); `shared/constants.js:38` (`PRICE_UNIT = 'credits'`); `trade.errors.js` (`'credits'`); `amountSc`/`balanceAfterSc` field names; `mysqlReportingSource.js` & `toUtcRange` & `certificates.routes.js` & `Market.jsx` edit modal (UTC vs Dhaka). | Mix of backend residuals, DB scripts awaiting team update, and older test fixtures. |

---

## J. Testing & Build Report (Actually Executed)

| Command | Result | Details |
| --- | --- | --- |
| `cd backend; npm test` | **PASS (exit 0)** | Vitest: **`18/18` files, `323/323` tests** (`5.17s`). Node analytics: **`25/25` tests** (`453ms`). |
| `cd backend; npm run test:contract` | **PASS (exit 0)** | `1/1` file (`tests/repositoryContract.test.js`), **`5/5` tests** (mock mode only; MySQL skipped). |
| `cd frontend; npm test` | **PASS (exit 0)** | Vitest: **`16/16` files, `37/37` tests** (`9.17s`). Note: benign `Reduced Motion` stderr warning from `motion`. |
| `cd frontend; npm run build` | **PASS (exit 0)** | Vite `5.4.21` built in `1.76s` (`dist/index.html` `0.88 kB`, CSS `42.16 kB`, JS `479.14 kB`). |
| `npm audit` (backend / frontend) | **Findings** | Backend: `6` (`3` moderate, `3` critical). Frontend: `10` (`4` moderate, `3` high, `3` critical). |

- **Notable test gaps:**
  - Frontend: **0 tests** for `UserImpactPage.jsx`, `UserShell.jsx` (which previously caught a live crash only in browser), `AdminShell.jsx`, `session.jsx`, `ConfirmDialog.jsx`, `Pager.jsx`, `AnalyticsCharts.jsx`, `Market` edit-expiry timezone, `Ledger` mobile cards.
  - Backend: **0 live MySQL tests**; `mysqlRepositories.test.js` mocks empty analytics rows (misses UTC-vs-Dhaka bug); no test for `mysqlTradeRepository.reverse()`, `mysqlTradeRepository.listLedger()` reversed summary bug, `meters.routes.js` `!updated === null`, `/api/wallets/activity` >200/1000 rows, Option A open listing created `>7` days ago, or `simulator.service.js` `body.solarHour` seasonal behavior.

---

## K. UI/UX Evaluation

- **Strengths:** Clean dual-portal separation; consistent `system-ui` font stack (`400`/`600`, `16px/1.5` body, `tabular-nums`); crisp `Day`/`Night` themes; clear `ConfirmDialog` for destructive actions; retry-safe `Idempotency-Key` trade drawer; mobile table-to-card switch on Energy Ledger.
- **Weaknesses vs `DESIGN.md` & Usability:**
  - **Accessibility:** Day `::selection` contrast is **1.59:1** (`app.css:81-82`); `MagneticTabs` lacks arrow-key / roving-tabindex navigation; custom modals in `Market`, `Ledger`, `AdminOperations`, `AdminDisputes`, `AdminLedger` lack Escape (except `AdminLedger`), focus traps, and focus restoration; several icon/row buttons lack entity-specific `aria-label`s; mobile hamburger menu lacks Escape/outside-click close and hides `ThemeSwitch`.
  - **Visual & CSS consistency:** `DESIGN.md` prohibits gradients, glows, entrance animations, all-caps, and `<13px` SVG text, yet `app.css` has `.charge-fill` gradient, pulse shadow, `8px`/`10px` radii, duplicated `@media (max-width: 768px)` & `.theme-switch` blocks, KPI cascade bug (`app.css:1058` beats `1022`), Day-mode `.admin-frame .btn-primary` yellow contradicting blue operator accent, `whileInView` bars in `UserImpactPage`/`Analytics`, `GRID OPERATOR` / raw `P2P_TRADE` enums, and SVG labels scaling to **`9.75px`** (`Street`) and **`12.07px`** (`AnalyticsCharts`/`TopologyPreview`).
  - **UX clarity:** Modal errors hidden behind backdrops across 4 pages; missing `.table-scroll-hint` on 6 tables; `AdminVerificationsPage` hides timestamp on phones; `Market` `Publish Surplus` form baseline shifts due to middle helper line; missing favicon & per-route `<title>`.
  - **Unused / dead UI code:** 8 unused icons in `AppIcons.jsx`, 12 unused CSS classes, 3 unused CSS vars, `BlurText`/`SpotlightCard` pass-through stubs, empty `features/dashboard/` scaffold, 26 `.gitkeep` files, `localStorage['sg_actor_id']` (write-only).

---

## L. Bugs & Technical Debt (Prioritized Evidence Table)

| # | Severity | Location | Verified Issue |
| --- | --- | --- | --- |
| 1 | **Critical** | `backend/src/modules/auth/auth.routes.js:30-42` | `GET /api/auth/accounts` exposes all emails & `SG-XXXXXX` codes (incl. Operator) unauthenticated. |
| 2 | **Critical** | `backend/src/middleware/demoIdentity.js:11-47` | Header `X-Demo-Participant-Id` is spoofable; login issues no signed token/session. |
| 3 | **Critical** | `backend/src/modules/analytics/reporting/mysqlReportingSource.js:24-29,62` | SQL groups in **UTC** while JS expects **Dhaka** bucket keys — mis-buckets/drops `18:00–23:59Z` rows (all seed readings). |
| 4 | **High** | `frontend/src/services/session.jsx:53,66-71,128` | Loads only 100 participants; users outside first 100 are silently logged out. |
| 5 | **High** | `backend/src/modules/wallets/wallets.routes.js:80,83` | `/api/wallets/activity` caps at `1000` wallet / `200` ledger rows; truncates older records & skews `meta.total`. |
| 6 | **High** | `backend/src/repositories/mock/mockMarketplaceRepository.js:158` | Option A drops open committed listings created `>7` days ago, allowing double-commit of recent surplus. |
| 7 | **High** | `database/docker-init/00_init.sh` + `05_coursework_privileges.sql` | CRLF in `00_init.sh`; missing `UPDATE` on `microgrid_zones` & `INSERT` on `participants`; `REVOKE` before `GRANT` (1147 risk). |
| 8 | **High** | `frontend/src/features/marketplace/pages/Market.jsx:268,285,818` | Edit Listing modal slices/saves raw **UTC** while labeling `"Expires At (Dhaka time)"` (6h shift). |
| 9 | **High** | `frontend/src/features/analytics/components/AnalyticsCharts.jsx:20` | Weekly X-axis labels slice `"Week of 2026-12-14"` to **`"2026-"`** on every tick. |
| 10 | **High** | `frontend/src/features/ledger/pages/Ledger.jsx:350-383,182` | Mobile cards omit **Raise Dispute** button; modal errors render behind backdrop. |
| 11 | **High** | `frontend/src/styles/app.css:81-82,1022 vs 1058` | Day `::selection` contrast **1.59:1**; `max-width: 640px` overrides `480px` forcing 2-col KPIs on phones. |
| 12 | **High** | `backend/src/repositories/mysql/mysqlTradeRepository.js:391-401` | MySQL `listLedger` summary fails to exclude reversed trades; `quote()` omits 3 fields & `isActive`; `reverse()` compares float. |
| 13 | **High** | `database/programmable/02_functions_and_procedures.sql:47,121` | `fn_effective_listing_status` marked `DETERMINISTIC` with `UTC_TIMESTAMP(3)`; `sp_execute_trade` misses `is_active`/role checks & emits bare `SELECT`. |
| 14 | **Medium** | `backend/src/modules/meters/meters.routes.js:104-119` | Dereferences `updated.*` before `if (!updated)` check (`TypeError` instead of 500 `INTERNAL_ERROR`). |
| 15 | **Medium** | `frontend/src/features/user/UserImpactPage.jsx:54-58` | `sharePct` divides **lifetime** `myGen` by **30-day** `gridGen` (can exceed `100%`). |
| 16 | **Medium** | `frontend/src/features/admin/AdminLedgerPage.jsx:37-44` | Entry-type tab filter runs on current 20-row page only; `Pager` ignores filter. |
| 17 | **Medium** | `frontend/src/features/admin/AdminOperationsPage.jsx` | 6-endpoint refetch storm on any filter change, cross-tab meter filter leak, modal errors hidden behind backdrop. |
| 18 | **Medium** | `frontend/src/features/admin/AdminDisputesPage.jsx:119` | Modal errors render behind backdrop; missing `'under_review'` tab. |
| 19 | **Medium** | `frontend/src/features/admin/AdminVerificationsPage.jsx` + `app.css:1068` | Phones `<=640px` hide `ID` & `Recorded (Dhaka time)`; error state falsely shows `"Queue is clear"`. |
| 20 | **Medium** | `backend/src/config/env.js:76-90` | `config.tariffLimits` completely unused; `min > max` fallback bug if `TARIFF_MIN_PRICE_BDT > 17.35`. |
| 21 | **Medium** | `backend/src/modules/disputes/disputes.routes.js:206-231` | `reverse()` + `updateDispute()` not atomic; concurrent operator resolves can overwrite note. |
| 22 | **Medium** | `backend/src/simulator/simulator.service.js:271,280` | `body.solarHour` drops `recordedAt` (loses monsoon/fog); `initialCandidateMs` called twice; `round3` cap rounding (+0.0005 kWh). |
| 23 | **Medium** | `frontend/src/features/analytics/pages/Analytics.jsx:254` | Trade Status Breakdown stuck on `"Loading…"` forever on initial API error. |
| 24 | **Low** | `frontend/index.html` & `app.css:1061,1075,1077` | Missing favicon (`/favicon.ico` 404), static tab title, SVG scaled text `9.75px`/`12.07px`, `display: grid` on `<td>`. |
| 25 | **Low** | `backend/src/modules/certificates/certificates.routes.js` & `shared/validation.js:98` | UTC date bounds instead of `Asia/Dhaka`; `Number(...)` coerces booleans on `participantId`/`zoneId`/`meterId`. |

---

## M. Missing Features & Limitations

- Real authentication (`HMAC`/JWT session tokens, `DEMO_MODE` gating, login rate limiting, `SESSION_SECRET` / `ACCESS_CODE_SALT` startup checks).
- SQL DDL, triggers, repos, and `admin/overview` live counts for the 6 expanded domain tables (`smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, `carbon_certificates`).
- MySQL parity for Phase 2/3 updates (`BD_ZONES`, `0.62` CO₂ factor, `4.63–17.35` price band, `Asia/Dhaka` bucketing, Option A 7-day window).
- Real external utility/weather/payment integration (all telemetry, tariffs, and taka balances are simulated).
- Favicon assets (`favicon.svg`, `32px` PNG, `180px` Apple touch icon) and dynamic page titles.
- 404 page & React Error Boundary; ESLint/Prettier scripts.
- Documentation sync across `README.md`, `PRODUCT.md`, `DESIGN.md`, and `docs/*` (nearly every doc file still contains pre-Phase 1–3 values: `Archivo`, `SC`, `0.45`, `Riverside/Hillcrest/Lakeside`, `1–100`, UTC, stale test counts; `DEMO_MODE` doesn't exist yet; `docs/DATABASE_SCHEMA.md` has multiple false statements vs current code).

---

## N. Deployment Readiness

- **Fresh GitHub ZIP (mock mode):** **YES — runs without Docker/MySQL.** Prerequisites: Node.js `18+` and `npm`. Copy `.env.example` → `.env`, `npm install`, `npm run dev` in both `backend/` (`:5000`) and `frontend/` (`:5173`). *(Note: `node_modules/` and `.env` are gitignored.)*
- **MySQL mode locally (`docker-compose.yml`):** **Not ready without fixes** (`00_init.sh` CRLF, missing `INSERT`/`UPDATE` grants, `05_coursework_privileges.sql` `REVOKE` error, 6 missing domain tables, UTC-vs-Dhaka reporting mismatch, live verification pending).
- **Production deployment:** **NOT ready.** Missing real auth/session tokens, rate limiting, `DEMO_MODE` off by default, secret validation, `npm audit` vulnerability remediation (`6` backend / `10` frontend), HTTPS/reverse-proxy/cookie config, graceful HTTP drain on shutdown, MySQL hosting + migrations for all 11 tables, and production frontend static hosting with SPA fallback routing (`VITE_API_BASE_URL` baked at build time).

---

## O. Priority-Based Improvement Opportunities

1. **Critical:** Replace `X-Demo-Participant-Id` trust with signed expiring session tokens + gate `GET /api/auth/accounts` & one-click login behind `DEMO_MODE`; protect unauthenticated personal/reading/participant routes; add login rate limiting; fix `mysqlReportingSource.js` UTC-vs-Dhaka bucketing (team DB scope).
2. **High:** Fix `session.jsx` 100-participant cap & double-fetch; fix Option A old committed listing double-commit; fix `/api/wallets/activity` truncation; fix `Market.jsx` edit-expiry Dhaka/UTC mismatch; fix `AnalyticsCharts.jsx` `"2026-"` weekly labels; fix `Ledger.jsx` mobile Raise Dispute button + hidden modal errors across 4 pages; fix `app.css` Day `::selection` contrast & `480px`/`640px` KPI cascade; fix `00_init.sh` CRLF & MySQL grants & `fn_effective_listing_status` & `sp_execute_trade` & `mysqlTradeRepository` reversed summary (team DB scope).
3. **Medium:** Fix `meters.routes.js` `!updated` order; fix `UserImpactPage.jsx` lifetime-vs-30d `sharePct`; fix `AdminLedgerPage` server-side type filter; stop `AdminOperationsPage` 6-endpoint refetch storm & cross-tab leak; fix `AdminVerificationsPage` mobile timestamp column & false empty-on-error; wire `config.tariffLimits` & remove `0.01..1000`/`'credits'` drift; align `toUtcRange` & `certificates.routes.js` to `Asia/Dhaka`; add missing tests (incl. `UserShell`, `UserImpactPage`, MySQL parity).
4. **Low:** Add `favicon.svg` + PNG/Apple icons + per-route `<title>`; fix `display: grid` on `<td>`; add `.table-scroll-hint`, modal Escape/focus traps, `MagneticTabs` arrow-key nav; align SVG scaled text `>=13px`; clean unused CSS/icons/exports/`dashboard/` scaffold & `SM-RIV/HIL/LAK` meter serials; sync `README.md`, `PRODUCT.md`, `DESIGN.md`, and `docs/*`.
5. **Optional future enhancements:** Add React Error Boundary + 404 route; unify `UserShell`/`AdminShell`; ESLint + CI workflow; `npm audit` dependency upgrades; real MySQL 8.4 integration CI job.

---

## P. Complete Project Understanding (End-to-End Flow)

1. **Startup:** `backend/src/server.js` loads env config (`DATA_SOURCE=mock` by default), seeds 3 fictional Bangladesh zones (`Mirpur`, `Dhanmondi`, `Agrabad`), 10 participants (9 residents + Operator `#10` Kamal Sarker), 252 daily deterministic readings (`2026-11-21..12-18`), 9 smart meters, 3 tariff plans (`৳4.63–৳17.35`, `0.62` CO₂), 8 listings, 4 settled trades, 17 wallet transactions, 4 maintenance logs, 2 disputes, and 3 pre-issued certificates (`0.45` CO₂). On non-test startup, `simulator.service.js` ticks every 30s (capped at 40 ticks) using Dhaka seasonal solar physics and interval-exact duration to append `unverified` readings.
2. **Entry & Session:** Visiting `http://localhost:5173` loads `SessionProvider` (health, first 100 participants, zones) and redirects unauthenticated visitors to `/login`, which currently lists demo accounts from `GET /api/auth/accounts` and signs in via `POST /api/auth/login` (`{ email | participantId, accessCode }`), storing `{ actorId, portal }` in `localStorage` and attaching `X-Demo-Participant-Id` on requests.
3. **Resident Loop (`/user/*`):** Prosumers and consumers inspect verified-only KPIs and submit manual `unverified` readings on `/user/dashboard`; prosumers list verified surplus from the last **7 Dhaka calendar days** (within the zone tariff band `৳4.63–৳17.35/kWh`) on `/user/marketplace`; buyers request server quotes and execute atomic trades with `Idempotency-Key` (updating listing stock, buyer/seller integer-paisa balances, `energy_ledger`, and `wallet_transactions`); residents audit history and file disputes on `/user/ledger`, withdraw open disputes on `/user/disputes`, and track CO₂ offset & certificates on `/user/impact`.
4. **Operator Loop (`/admin/*`):** Operators monitor 13 KPIs on `/admin/overview`, approve/reject unverified readings on `/admin/verifications` (immediately unlocking surplus), manage smart meters, maintenance logs, zone tariffs, and carbon certificates on `/admin/operations`, resolve disputes (dismiss or post linked `REVERSAL` + wallet refund/clawback) on `/admin/disputes`, audit and reverse ledger entries on `/admin/ledger`, manage zone statuses and resident accounts on `/admin/directory`, and inspect Dhaka-bucketed SVG charts and hashed participant rankings (`P-XXXXXX`) on `/admin/analytics`.
5. **Storage Boundary:** In `DATA_SOURCE=mock`, everything above runs in memory across modular async repositories. In `DATA_SOURCE=mysql`, core reads/writes hit MySQL 8.4 via parameterized SQL, views, UDFs, and `sp_execute_trade`, while the 6 expanded operations tables remain unmounted (`404`) pending the database team's SQL DDL, grant fixes, and parity updates.

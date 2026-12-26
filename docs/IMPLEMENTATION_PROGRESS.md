# SolarGrid Ledger — Implementation Progress & Master Plan

> Created in **Phase 0** of the Master Implementation Prompt (`writing-block.md`) on `2026-12-26`. Updated sequentially as each phase completes.

---

## 1. Baseline Git Status & Repository Snapshot

- **Current branch:** `main` at `63b248c` (`origin/main`, commit `ADDED` containing the prior `README.md` update)
- **Feature branch:** `ui/daylight-themes` at `a93b26f` (`origin/ui/daylight-themes`, 1 commit behind `main`)
- **Working tree at Phase 0 start:** Clean (0 modified, 0 untracked)
- **Root files check:**
  - No root `package.json` (only `backend/package.json` and `frontend/package.json`).
  - No `backend/README.md` or `frontend/README.md` (only root `README.md`).
  - **Stray tracked files confirmed via `git ls-files`:** `A_Ooowl.cpp`, `.cph/.A_Ooowl.cpp_3c45c21b7adbff2bc48a7ab20f1b7c4a.prob`, `add-user.patch`, `day-night-mode.patch`.
- **Path discrepancy vs prompt:** Session context lives at `frontend/src/services/session.jsx` (not `frontend/src/context/session.jsx`).
- **Default runtime mode:** `DATA_SOURCE=mock` (preserved across all phases).
- **Live MySQL 8.4 status:** Port `3306` is not listening in this environment; live MySQL verification is **BLOCKED / NOT RUN**.

### Exact Dependency Versions
- **Backend (`backend/package.json`):** `cors ^2.8.5`, `dotenv ^16.4.7`, `express ^4.21.1`, `helmet ^8.0.0`, `morgan ^1.10.0`, `mysql2 ^3.11.5`; dev: `supertest ^7.0.0`, `vitest ^2.1.8`.
- **Frontend (`frontend/package.json`):** `motion ^12.0.0`, `react ^18.3.1`, `react-dom ^18.3.1`, `react-router-dom ^6.28.0`; dev: `@testing-library/jest-dom ^6.6.3`, `@testing-library/react ^16.1.0`, `@vitejs/plugin-react ^4.3.4`, `jsdom ^25.0.1`, `vite ^5.4.11`, `vitest ^2.1.8`.

---

## 2. Baseline Verification Results (Prior to Edits)

| Suite | Command | Result |
| :--- | :--- | :--- |
| Backend unit/integration | `cd backend && npm test` | **PASSED** — `16 passed (16)` files, `308 passed (308)` tests (`3.71s`) |
| Backend contract (mock) | `cd backend && npm run test:contract` | **PASSED** — `1 passed (1)` file, `5 passed (5)` tests (`1.45s`) |
| Backend analytics | `cd backend && npm run test:analytics` | **PASSED** — `25 passed, 0 failed` (`358ms`) |
| Frontend tests | `cd frontend && npm test` | **PASSED** — `16 passed (16)` files, `36 passed (36)` tests (`9.46s`) |
| Frontend build | `cd frontend && npm run build` | **PASSED** — `463` modules, `dist/assets/index-DS1oCBGY.js 478.22 kB` (`2.24s`) |
| Live MySQL 8.4 contract | `RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql npm run test:contract` | **NOT RUN** (port `3306` unavailable) |

---

## 3. Verified Problems & Planned Changes

1. **Phase 1 — Repository Cleanup:** Remove confirmed stray tracked files (`A_Ooowl.cpp`, `.cph/`, `add-user.patch`, `day-night-mode.patch`) and update `.gitignore` to ignore `*.patch` and `.cph/`.
2. **Phase 2 — Mock-Mode Backend & Session Fixes:**
   - Add `ACCESS_CODE_SALT=change-me-demo-salt` to `backend/.env.example`.
   - Fix missing `TradeError` import in `backend/src/modules/trades/trade.service.js:5,87` + add direct unit test.
   - Review `simulator.service.js` / `env.js` defaults (`AUTO_TELEMETRY_INTERVAL_SEC=30`, `AUTO_TELEMETRY_MAX_TICKS=120`) and adjust `DEFAULT_MAX_TICKS` default safely (e.g. `40` ticks = 20 minutes of live feed, 360 max unverified rows instead of 1,080) while keeping automatic telemetry enabled by default.
   - Fix stale `localStorage` session race in `frontend/src/services/session.jsx:107-110` so `refreshCapacity(actorId)` runs only after `refreshSession()` validates `actorId`.
3. **Phase 3 — Frontend Polish & Responsive Check:**
   - Fix `.login-split > .theme-switch` overlapping/touching `.auth-card` at `1280×800` in `frontend/src/styles/app.css:938` (and check `1440×900`, `1024×768`, `768×1024`, `390×844` across both portals & both themes).
4. **Phase 4 — Mock-Mode Workflow Validation:** Verify Resident & Admin workflows via automated tests + browser checks.
5. **Phase 5 — MySQL 8.4 Readiness & SQL Fixes (Prepared, NOT Live-Tested):**
   - `database/docker-init/00_init.sh`: add `UPDATE` on `microgrid_zones` and `INSERT` on `participants`.
   - `database/queries/05_coursework_privileges.sql`: add `UPDATE` on `microgrid_zones` and `INSERT` on `participants`; fix `REVOKE UPDATE, DELETE ON energy_ledger` so fresh runs do not hit MySQL error `1147`.
   - `database/programmable/02_functions_and_procedures.sql`: declare `fn_effective_listing_status` as `NOT DETERMINISTIC`; check buyer & seller `is_active = 1` inside `sp_execute_trade`.
   - `backend/src/repositories/mysql/mysqlTradeRepository.js`: exclude reversed `P2P_TRADE` rows from `listLedger()` summary; return `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` from `quote()`; map new active-account signal errors.
   - `database/seed/01_seed_demo_data.sql`: make open listing expiration dates safely future-relative (`GREATEST(DATE_ADD(created_at, INTERVAL 1 DAY), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL N DAY))`) and keep listing 8 expired.
   - Document tariff validation parity (requires Phase 6 `tariff_plans` table in MySQL) and 1+10 schema parity gaps.
6. **Phase 6 — Six Missing MySQL Operations Tables (Group Ownership Respect):**
   - Clearly separate completed safe prep (A), group-member SQL/repository work (B), and live MySQL 8.4 verification (C) inside `docs/DATABASE_10_TABLE_CONTRACT.md` without inventing unverified DDL wired into `00_init.sh` or returning fake MySQL data.
7. **Phase 7 — CSE 384 SQL Requirements Matrix:** Deliver `docs/CSE384_SQL_REQUIREMENTS_MATRIX.md` mapping every rubric requirement → SQL file → repository → endpoint → test evidence (noting `self-join` is already live in `mysqlReportingSource.js`, while `DISTINCT`, `HAVING`, and `UNION` are live in mock mode and static SQL-only for MySQL until Phase 6).
8. **Phase 8 — Five-Member Contribution Allocation:** Deliver `docs/TEAM_DATABASE_CONTRIBUTIONS.md` allocating 2 domain tables per member (`Member 1`–`Member 5`) plus `participants` as shared login infrastructure, preserving `database/member_contributions/`.
9. **Phase 9 — Documentation Refresh:** Update `docs/SYSTEM_FULL_OVERVIEW.md`, `docs/DEMO_SCRIPT.md`, `docs/ER_DIAGRAM.md`, `docs/DATABASE_10_TABLE_CONTRACT.md`, and `README.md` to accurately separate `mock`, `mysql-ready`, and `pending integration`.
10. **Phase 10 — Final Verification:** Run all 5 test/build suites, static checks (imports, secrets, local paths), and browser QA (including `1280×800` & `390×844` checks).

---

## 4. Protected Features & Boundaries

- Keep `DATA_SOURCE=mock` as the default (zero Docker/MySQL requirement for GitHub ZIP users).
- Preserve exact 1 + 10 table architecture (no renames/merges/duplicates; no ORM).
- Preserve both Resident (`/user/*`) and Admin (`/admin/*`) portals, `Day`/`Night` themes, `Street.jsx` Day/Twilight/Night visualization, `Email/Gmail` or `User ID` + `SG-XXXXXX` access-code login, `Add user` credentials card, and automatic background telemetry (no manual simulator controls, all incoming readings `unverified`).
- Do **not** connect to, reset, or run destructive commands on any live database.
- Do **not** commit or push automatically.

---

## 5. Phase Completion Log

- **Phase 0:** COMPLETE (`2026-12-26`).
- **Phase 1 (Repository Cleanup):** COMPLETE (`2026-12-26`) — removed `A_Ooowl.cpp`, `.cph/.A_Ooowl.cpp_3c45c21b7adbff2bc48a7ab20f1b7c4a.prob`, `.cph/`, `add-user.patch`, and `day-night-mode.patch` via `git rm`; updated `.gitignore` with `.cph/` and `*.patch`.
- **Phase 2 (Mock-Mode Backend & Session Fixes):** COMPLETE (`2026-12-26`) — added `ACCESS_CODE_SALT=change-me-demo-salt` to `backend/.env.example`; lowered `AUTO_TELEMETRY_MAX_TICKS` default from `120` to `40` in `backend/.env.example`, `backend/src/config/env.js`, and `backend/src/simulator/simulator.service.js` (updated `backend/tests/simulator.test.js` and `backend/src/tests/app.test.js`); imported missing `TradeError` in `backend/src/modules/trades/trade.service.js` and added direct `ACCOUNT_INACTIVE` regression test in `backend/src/tests/trades.test.js`; guarded `refreshCapacity` with `if (!authReady) return;` in `frontend/src/services/session.jsx`.
- **Phase 3 & 4 (Frontend Polish, Responsive QA & Mock-Mode Workflow Validation):** COMPLETE (`2026-12-26`) — fixed `.login-split` (`position: relative; padding-top: 4.25rem`) and `.login-split > .theme-switch` (`top: 1rem; right: clamp(1rem, 3vw, 1.5rem); z-index: 5`), plus `padding-top: 4rem` at `max-width: 960px` in `frontend/src/styles/app.css`. Live browser QA on `http://localhost:5173` confirmed `20.75px` vertical gap at `1280×800`, zero overflow at `1280×800`, `1440×900`, `1024×768`, `768×1024`, and `390×844`, Day/Night reload persistence, `0` console errors, `0` failed requests, all 5 Resident routes (`/user/*`), all 7 Admin routes (`/admin/*`), and `Add user` credentials card (`#11 · SG-DS8WTT`).
- **Phase 5 & 6 (MySQL 8.4 Readiness & 6 Missing Operations Tables — Scope Clarification Honored):** REVERTED to untouched baseline & DOCUMENTED (`2026-12-26`) — per user clarification that group members own MySQL 8.4 code, restored `database/docker-init/00_init.sh`, `database/programmable/02_functions_and_procedures.sql`, `database/queries/05_coursework_privileges.sql`, `database/seed/01_seed_demo_data.sql`, `backend/src/repositories/mysql/mysqlTradeRepository.js`, and `backend/src/tests/mysqlRepositories.test.js` back to `HEAD` untouched, and captured every SQL/repository correction, 6-table DDL/repo scope, CSE 384 mapping, and live verification step inside `docs/MYSQL_TEAM_HANDOFF.md` and `docs/DATABASE_10_TABLE_CONTRACT.md`.
- **Phase 7 (CSE 384 SQL Requirements Matrix):** COMPLETE (`2026-12-26`) — created `docs/CSE384_SQL_REQUIREMENTS_MATRIX.md`.
- **Phase 8 (Five-Member Contribution Allocation):** COMPLETE (`2026-12-26`) — created `docs/TEAM_DATABASE_CONTRIBUTIONS.md` (`Member 1`–`Member 5`, 2 counted domain tables each + `participants` shared login table; `database/member_contributions/` preserved).
- **Phase 9 (Documentation Refresh):** COMPLETE (`2026-12-26`) — updated `README.md`, `docs/SYSTEM_FULL_OVERVIEW.md`, `docs/DEMO_SCRIPT.md`, `docs/ER_DIAGRAM.md`, `docs/DATABASE_10_TABLE_CONTRACT.md`, plus new `docs/MYSQL_TEAM_HANDOFF.md`.
- **Phase 10 (Final Automated Verification):** COMPLETE (`2026-12-26`) — fixed `app.test.js:156` (`maxTicks: 40`), verified all 5 suites (`backend npm test` `16/16` files / `309/309` tests, `test:contract` mock `5/5`, `test:analytics` `25/25`, `frontend npm test` `16/16` files / `36/36` tests, `frontend npm run build` `463` modules), clean path/secret scans, live MySQL 8.4 **`NOT RUN`** (port `3306` unavailable).

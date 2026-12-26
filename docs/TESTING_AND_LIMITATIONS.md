# SolarGrid Ledger — Testing and Known Limitations

## Automated Tests & Build (Updated Dual-Portal Suite)
- **Backend Vitest (`cd backend && npm test`):** Covers config, zones summary, readings (including mandatory auth & resident self-scoping), participants, marketplace browse/lifecycle/concurrency, trades/integration, `ACCOUNT_INACTIVE` guards, analytics mock reversal parity, and mocked-pool MySQL repository unit tests. **288 tests passing across 13 files.**
- **Backend Contract (`cd backend && npm run test:contract`):** **5 tests passing** in `mock` mode. *(Live MySQL contract mode requires `RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql` against a live MySQL 8.4 server.)*
- **Backend Analytics (`cd backend && npm run test:analytics`):** Node built-in test runner. **25 tests passing.**
- **Frontend Vitest (`cd frontend && npm test`):** Covers **all active dual-portal components** (`LoginPage`, `ProtectedRoute`, `UserDashboardPage`, `Market`, `Ledger`, `AdminVerificationsPage`, `AdminLedgerPage`, `AdminDirectoryPage`, `Analytics`) plus `liveApi` helpers. **25 tests passing across 10 files.** (Legacy unreachable single-portal files and tests were removed.)
- **Frontend Production Build (`cd frontend && npm run build`):** Builds cleanly with Vite 5.

## Known Limitations & Boundaries
1. **Demo Identity Is Not Real Authentication:** `X-Demo-Participant-Id` exists strictly for university demonstration. Although suspended accounts are now rejected with `403 ACCOUNT_INACTIVE` and `POST /api/readings` requires identity, clients can still supply any active demo participant ID.
2. **Live MySQL 8.4 Verification NOT RUN:** This environment lacks `docker` and MySQL 8.4 (only `MySQL Shell 8.0` is present). All SQL files and `mysql*` repositories were left untouched for the database owner.
3. **Analytics Mock vs. MySQL Parity:** `reporting.source.adapter.js` now computes `effectiveStatus` (`completed`, `reversed`, `reversal`) for mock ledger entries. MySQL `quote()` and `listLedger()` summary parity remain deferred (see below).
4. **In-App Scope Note:** No real-money payments, no live IoT meter feeds, no password/JWT auth, and no automated penetration test.

## Deferred Database Tasks — Assigned to Groupmate
- Grant `UPDATE` on `solargrid_ledger.microgrid_zones` to `'solargrid_app'` in `database/docker-init/00_init.sh` and `database/queries/05_coursework_privileges.sql`.
- Fix `REVOKE UPDATE, DELETE ON energy_ledger` in `05_coursework_privileges.sql` (fails if never granted).
- Mark `fn_effective_listing_status` as `NOT DETERMINISTIC` (it calls `UTC_TIMESTAMP(3)`).
- Exclude reversed trades from `listLedger()` summary totals in `mysqlTradeRepository.js`.
- Return `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` from `mysqlTradeRepository.js` `quote()`.
- Enforce `is_active = 1` for buyer and seller inside `sp_execute_trade`.
- Run live MySQL 8.4 verification (`01_verify_schema_and_seed.sql`, `02_constraint_negative_tests.sql`, `RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql npm run test:contract`).
- Optionally wire `DISTINCT`, `HAVING`, and `UNION` into live backend APIs.
- Refresh fixed seed timestamps in `01_seed_demo_data.sql` before demos after `2027-01-12`.

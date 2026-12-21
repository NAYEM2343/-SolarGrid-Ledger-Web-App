# SolarGrid Ledger — Progress Log

Branch: `feat/integration-tasks-10-16` (created from `feat/task-09-analytics-reporting`, merged with `db/schema-and-seed`).

| Task | Status | Summary |
|---|---|---|
| Task 10 | COMPLETED | Audited frontend/backend API contracts, exported shared `API_BASE_URL` and `ApiError` from `apiClient.js`, reused them in `tradesApi.js`, documented actual contracts in `docs/API_CONTRACT.md`. |
| Task 12 | COMPLETED (live MySQL NOT RUN) | Added MySQL env config (`env.js`, `.env.example`), shared pool & readiness helper (`config/db.js`), `mysqlEnergyRepository.js`, `mysqlMarketplaceRepository.js`, wired `repositories/index.js` (no silent mock fallback), added `/health/ready`, and unit-tested with `mysqlRepositories.test.js`. |
| Task 13 | COMPLETED (live MySQL NOT RUN) | Implemented atomic MySQL trade execution (`mysqlTradeRepository.js`) using `READ COMMITTED`, `FOR UPDATE` listing lock, sorted-ID wallet lock order, SQL-side `ROUND(qty * price, 2)`, optimistic listing update, `UNIQUE(buyer_id, idempotency_key)` replay/conflict handling, and guaranteed rollback/release. Mounted `POST /api/trades/execute` alias. Verified all paths via mocked-pool unit tests. |
| Task 14 | COMPLETED (live MySQL NOT RUN) | Added `03_coursework_queries.sql`, `04_coursework_dml_and_transactions.sql`, `05_coursework_privileges.sql`, `database/programmable/01_views.sql`, `database/programmable/02_functions_and_procedures.sql`, and `docs/COURSEWORK_SQL_COVERAGE.md` aligned to `01_create_tables.sql`. |
| Task 15 | COMPLETED | Ran static XSS/injection/secret scan (0 findings), verified `.gitignore` protects `.env`, ran full backend vitest + analytics tests + frontend vitest + Vite production build. |
| Task 16 | COMPLETED | Created `docs/API_CONTRACT.md`, `docs/SETUP_GUIDE.md`, `docs/DEMO_SCRIPT.md`, `docs/TESTING_AND_LIMITATIONS.md`, and `docs/PROGRESS_LOG.md`. |

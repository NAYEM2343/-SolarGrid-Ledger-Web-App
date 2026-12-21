# SolarGrid Ledger — Testing and Known Limitations

## Automated Tests Executed
- **Backend Vitest suite (`backend`: `npm test`):** Includes app/config, zones summary, readings, participants, marketplace browse/lifecycle/concurrency, mock trades/integration, and MySQL repository/transaction unit tests (`mysqlRepositories.test.js`).
- **Backend Analytics (`backend`: `npm run test:analytics`):** Uses Node's built-in test runner (`node --test`).
- **Frontend Vitest suite (`frontend`: `npm test`):** Covers `apiClient`, dashboard, marketplace, `TradeForm`, `LedgerPage`, and analytics components/formatting.
- **Frontend Production Build (`frontend`: `npm run build`):** Vite production bundle builds cleanly.
- **Static Security Scan:** Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `child_process`, or hardcoded passwords in `frontend/src` and `backend/src` (non-test).

## Known Limitations & External Blockers
1. **Live MySQL 8.4 Verification NOT RUN:** This environment only has MySQL Server 8.0 installed locally (no MySQL 8.4, no `docker`, and no configured `solargrid_admin` login-path). Therefore:
   - Schema scripts (`00_create_database.sql` through `02_ledger_immutability_triggers.sql`) and seed (`01_seed_demo_data.sql`) were **not** executed live here.
   - Verification queries (`01_verify_schema_and_seed.sql`, `02_constraint_negative_tests.sql`), coursework SQL (`03`–`05`, views, UDFs, `sp_execute_trade`), and live MySQL concurrency/rollback tests against a real server were **not** executed live here.
   - `mysqlTradeRepository.js`, `mysqlEnergyRepository.js`, and `mysqlMarketplaceRepository.js` were verified via mocked-pool unit tests (`mysqlRepositories.test.js`).
2. **Demo Identity is Not Authentication:** `X-Demo-Participant-Id` exists strictly for university demonstration and is not a security boundary. Real authentication (JWT/sessions + password hashing) is out of scope for this coursework phase.
3. **API Envelope Note:** Trade/ledger endpoints keep their Task 08 bare JSON response shape (`{ quote }`, `{ trade, replayed }`, `{ trades }`, `{ entries }`) for backward compatibility with existing frontend components and tests; errors use the standard `{ success: false, error }` envelope.
4. **Security Audit Scope:** Automated checks and code review reduce common issues (SQL injection via parameterization, XSS avoidance, credential-safe errors, least-privilege grants) but do not constitute a formal penetration test or guarantee complete security.

# SolarGrid Ledger — Antigravity Master Execution Guide

**Repository:** https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App  
**Local project root:** `C:\MAIN_DRIVE\B\solargrid-ledger`  
**Project:** Smart Solar Microgrid & Peer-to-Peer Energy Trading System

## How Antigravity must use this file

You are the implementation and integration agent for this existing project. Work inside the existing local repository. Inspect files before changing them. Implement one task at a time, run checks, report actual results, and wait for approval before proceeding.

Claude may provide code files and a task-specific integration prompt. Treat those as inputs, compare them with existing files, and place them at the correct paths safely.

### Safety rules

- Never recreate the project in a nested folder.
- Never delete working code or overwrite files blindly.
- Never run `git reset --hard`, `git clean -fd`, force-push, or rewrite Git history.
- Do not change the `origin` remote.
- Do not commit `.env` files, passwords, tokens, API keys, or other secrets.
- Do not push to GitHub unless explicitly asked.
- Do not claim tests/builds passed unless you actually ran them.
- Do not silently change the approved stack.
- If files or decisions conflict, stop and report the conflict.

## 1. Project goals

Build a university database-course application for a rooftop solar microgrid. The three graded features are:

1. Energy dashboard and meter monitoring.
2. P2P energy marketplace.
3. Atomic trade execution and auditable energy ledger.

Authentication and user management are supporting features, not replacements for these three.

### Technology stack

- Frontend: React + Vite + JavaScript
- Backend: Node.js + Express
- Database: MySQL 8.4
- Driver: `mysql2`
- Early development: mock repositories and fictional seed data
- Later development: MySQL repositories using parameterized SQL

Do not switch to TypeScript, Next.js, MongoDB, Firebase, Supabase, or an ORM without explaining why and obtaining approval.

### Core database tables

- `microgrid_zones`
- `participants`
- `meter_readings`
- `energy_listings`
- `energy_ledger`

Coordinate SQL changes with existing team work and branches. Do not replace teammate SQL without reviewing it.

## 2. Start with a read-only local audit

A previous audit verified the GitHub root and README but could not inspect local files or repository subfolders. Therefore, inspect the real local project before making changes.

Run:

```powershell
Set-Location "C:\MAIN_DRIVE\B\solargrid-ledger"
git status -sb
git log --oneline -n 10
git remote -v
git branch --show-current
git ls-files
Get-Content .gitignore
Get-ChildItem -Recurse -File -Force |
  Where-Object { $_.FullName -notmatch '\\node_modules\\|\\\.git\\|\\dist\\|\\build\\' } |
  Select-Object -ExpandProperty FullName
```

Inspect existing `package.json`, `.env.example`, documentation, and SQL files. Report what exists. Do not assume the previous audit is a current file inventory.

## 3. Architecture rules

### Backend layering

Use:

`route → controller → service → repository interface`

- Routes define HTTP paths and middleware.
- Controllers handle HTTP only.
- Services own business rules.
- Repositories own persistence.
- Services must not import `mysql2` or access the mock store directly.
- Select mock or MySQL through explicit configuration such as `DATA_SOURCE=mock|mysql`.
- Multi-table writes must use a unit-of-work abstraction.
- Mock unit of work must restore state on failure.
- MySQL unit of work must use one pooled connection and a real transaction.

### Frontend

- React Router pages live under `frontend/src/features/*`.
- All HTTP goes through `frontend/src/services/apiClient.js`.
- Fixture mode may be used before the backend is ready, but fixtures must match the real API envelope.
- The frontend must not calculate authoritative balances, trade totals, or available quantities.
- Frontend unit helpers are display-only.

### API envelope

Success:

```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A readable explanation",
    "details": []
  }
}
```

Status conventions:

- `400`: malformed request or JSON
- `422`: field validation failure
- `404`: resource not found
- `409`: business conflict, duplicate, insufficient availability, or idempotency conflict
- `500`: unexpected server error

Transmit decimals as strings, for example `"12.500"`, to avoid JavaScript floating-point drift.

## 4. Domain rules and default decisions

Use these defaults unless existing approved project documentation or team SQL explicitly conflicts. If there is a conflict, report it rather than silently choosing.

1. One meter per participant; readings are keyed by participant.
2. Readings are hourly and use UTC interval start.
3. Energy is kWh stored as `DECIMAL(12,3)`.
4. Wallet credits use `DECIMAL(12,2)`.
5. Listing price is credits per kWh.
6. Trade total is `ROUND(quantity × unit price, 2)`, half away from zero. JavaScript and SQL must use the same rule.
7. Ledger is append-only. A reversal is a new row referencing the original, not an edit to history.
8. Listing quantity cannot exceed seller's unlisted verified surplus.
9. There is no real login unless explicitly implemented. A demo “acting as” selector is not authentication and must be labelled as a demo limitation.
10. CO₂ estimate uses verified readings only; default factor is `0.45 kg CO₂ per generated kWh`, labelled an estimate.
11. Only prosumers may create listings.
12. Partial fills are allowed. Partly sold listing becomes `PARTIAL`; fully sold becomes `SOLD`.
13. Duplicate readings are rejected on `(participant_id, interval_start)` with `409 DUPLICATE_READING`.
14. Reading values are non-negative with at most three decimal places. Battery state of charge, if present, is 0–100.
15. Reject future reading timestamps.

## 5. Core workflows

### Dashboard and readings

- Load zone summary and meter readings with zone/date filters.
- Show generated, consumed, and net surplus in kWh.
- Show CO₂ as an estimate from verified readings only.
- Record readings through `POST /api/readings`.
- Validate participant, non-negative values, precision, UTC interval, future timestamps, and battery state of charge.
- Reject duplicate participant/interval readings.

### Marketplace

- `GET /api/listings` supports seller, zone, price range, status, sorting, and pagination where appropriate.
- `GET /api/listings/:id` returns details.
- `POST /api/listings` validates seller, prosumer status, quantity, price, expiry, and available verified surplus.
- `PATCH /api/listings/:id/cancel` is owner-only and allowed only for eligible open listings.
- Expired listings must be handled consistently and documented.

### Trade preview, execute, and ledger

Preview: `POST /api/trades/preview`

- Non-binding and read-only.
- Accept buyer ID, listing ID, and requested quantity.
- Return seller, unit price, server-computed total, and whether buyer balance is sufficient.
- Writes nothing.

Execute: `POST /api/trades/execute`

- Require an `Idempotency-Key` header.
- Body contains only `buyerId`, `listingId`, and `quantityKwh`.
- Never trust client-supplied seller ID, price, total, balance, or privileged status.
- Lock listing row with an appropriate strategy such as `SELECT ... FOR UPDATE`.
- Validate status, expiry, quantity, and self-trade.
- Lock buyer and seller rows in ascending ID order to reduce deadlocks.
- Calculate total from locked listing price.
- Debit buyer with a guarded sufficient-balance update; credit seller.
- Decrement listing availability and set `SOLD` or `PARTIAL`.
- Insert a `COMPLETED` ledger record.
- Commit only after every operation succeeds.
- Roll back on every error and release the connection in `finally`.
- Prevent overselling and duplicate execution.

Ledger: `GET /api/trades/ledger`

- Paginated and filterable by zone, participant, and date.
- Ordinary app users cannot update or delete historical ledger rows.

## 6. API route proposal

Base path `/api`; health endpoint `/health`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Server health |
| GET | `/api/zones` | List zones |
| GET | `/api/zones/:id` | Zone details |
| GET | `/api/zones/summary` | Zone summary |
| GET | `/api/participants` | List participants |
| GET | `/api/participants/:id/profile` | Participant profile |
| GET | `/api/readings` | Filtered readings |
| GET | `/api/readings/summary` | Dashboard KPIs |
| POST | `/api/readings` | Record reading |
| GET | `/api/listings` | Browse listings |
| GET | `/api/listings/:id` | Listing detail |
| POST | `/api/listings` | Create listing |
| PATCH | `/api/listings/:id/cancel` | Cancel listing |
| POST | `/api/trades/preview` | Non-binding trade preview |
| POST | `/api/trades/execute` | Atomic trade |
| GET | `/api/trades/ledger` | Ledger history |
| GET | `/api/analytics/surplus-leaders` | Surplus leaders |
| GET | `/api/analytics/unlisted-surplus` | Unlisted surplus |
| GET | `/api/analytics/zone-revenue` | Zone revenue |

## 7. Target folder structure

This is a target, not proof that each file exists. Preserve the current structure and extend it safely.

```text
solargrid-ledger/
├── README.md
├── .gitignore
├── .gitattributes
├── .editorconfig
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   ├── .env.example
│   └── src/
│       ├── main.jsx
│       ├── app/
│       ├── components/{layout,common,data-display,feedback}/
│       ├── features/{dashboard,marketplace,ledger,analytics}/
│       ├── services/
│       ├── lib/
│       └── styles/
├── backend/
│   ├── package.json
│   ├── .env.example
│   └── src/
│       ├── server.js
│       ├── app.js
│       ├── config/
│       ├── middleware/
│       ├── shared/
│       ├── modules/{zones,participants,readings,listings,trades,analytics}/
│       ├── repositories/{contracts.js,index.js,mock,mysql}/
│       └── tests/
├── database/{tables,seed,programmable,queries,security}/
├── docs/{architecture,decisions,test-evidence}/
└── scripts/
```

## 8. Implementation task sequence

Execute only the task I request. Do not automatically continue.

| Task | Scope | Main deliverables |
|---|---|---|
| 01 | Foundation and conventions | `.editorconfig`, `.gitattributes`, safe `.gitignore` merge, env templates, `docs/conventions.md`, README table fixes |
| 02 | Contract and domain rules | `docs/api-contract.md`, units/money spec, error catalogue, schema decisions |
| 03 | Backend foundation | `app.js`, `server.js`, config, middleware, response envelope, error handling, unit/money helpers, tests |
| 04 | Repository contracts and mock store | Interfaces, seed data, mock unit of work with rollback |
| 05 | Zones, participants, readings | Routes, services, duplicate protection, summaries |
| 06 | Listings | Create, cancel, search, expiry, verified-surplus rule |
| 07 | Trades and ledger | Preview, atomic execute, idempotency, ledger reads, concurrency tests |
| 08 | Analytics backend | Surplus leaders, unlisted surplus, zone revenue |
| 09 | Frontend foundation | Vite shell, router, design tokens, API client, fixture mode, layout |
| 10 | Dashboard UI | KPIs, zone table, reading form, filters |
| 11 | Marketplace UI | Browse, search, sort, create, cancel |
| 12 | Trade and ledger UI | Preview, confirmation, history, error states |
| 13 | Analytics UI and polish | Analytics sections, responsive and accessibility pass |
| 14 | Mock-phase integration | Wire UI to API, verify journeys, update README run commands |
| 15 | MySQL schema and SQL objects | DDL in FK order, seeds, 2+ views, procedure, function, security demo, coverage matrix |
| 16 | MySQL adapter and final verification | Repositories, `DATA_SOURCE` switch, equivalence tests, evidence |

Backend Tasks 03–08 and frontend Tasks 09–13 may run as separate tracks only after the API contract is agreed. Task 15 must coordinate with the team's SQL work.

## 9. Database coursework requirements

The final SQL pack must demonstrate all of these using actual schema names:

- At least five normalized tables.
- PK, FK, `NOT NULL`, `UNIQUE`, `CHECK`, `DEFAULT`.
- CRUD.
- `WHERE`, `ORDER BY`, `DISTINCT`.
- `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`.
- `GROUP BY`, `HAVING`.
- `UNION`.
- `IN`, `EXISTS`, `NOT EXISTS`.
- Multiple joins.
- String functions and `LIKE`.
- At least two views.
- At least one stored procedure.
- At least one user-defined function.
- Transactions with `COMMIT` and `ROLLBACK`.
- `CREATE USER`, `GRANT`, and `REVOKE`.

Use `database/tables/`, `database/seed/`, `database/programmable/`, `database/queries/`, and `database/security/`. Create a coverage matrix mapping each requirement to exact SQL files and statements. Do not claim SQL work is complete until it has been run against MySQL 8.4.

## 10. Risk controls and required tests

| Risk | Required control |
|---|---|
| Partial trade writes | One unit of work; force failures and verify rollback |
| Concurrent overselling | Row locks and guarded quantity update; competing-request test |
| Deadlocks | Fixed lock order; safe retry only if designed |
| Double submission | Database-backed idempotency key with unique constraint |
| Decimal drift | Decimal strings at API boundary; consistent arithmetic |
| Duplicate readings | Unique participant + interval key, mirrored in mock |
| Join fan-out | Aggregate readings before joining one-to-many relations |
| Mock/MySQL mismatch | Shared repository contract and equivalent tests |
| Forged trade values | Server derives seller, price, total, and balance |
| Ledger tampering | Append-only policy and restricted grants |
| Unused SQL coursework | Map each SQL feature to an endpoint/page |
| Secret exposure | `.env.example` only; inspect staged files |

Test reading creation and duplicate rejection, listing lifecycle and surplus checks, trade preview, successful trade, insufficient quantity/balance, self-trade, idempotency, concurrent buyers, forced rollback, analytics boundaries, and frontend loading/empty/error states.

## 11. Per-task Antigravity procedure

For each task:

1. Inspect relevant files, package scripts, Git status, and docs.
2. List files to create or modify before broad changes.
3. Apply the smallest safe implementation.
4. Integrate imports, routes, environment variables, and API contracts.
5. Install only required dependencies and explain package changes.
6. Run relevant tests, lint, and build commands.
7. Run the app and manually verify the requested workflow where possible.
8. Update documentation for changed contracts or setup.
9. Report actual results and remaining issues.
10. Stop and wait for approval before the next task.

### Task request template

```text
Execute Task [NUMBER] from ANTIGRAVITY_MASTER_EXECUTION_GUIDE.md.

Repository:
https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App

Local root:
C:\MAIN_DRIVE\B\solargrid-ledger

First inspect the current repository and task dependencies. Preserve existing working files. Show the proposed file changes, then implement only this task. Run relevant checks and report actual results. Do not proceed to the next task. Do not push to GitHub unless I explicitly ask.

If Claude-generated files or a task-specific prompt are attached, treat them as implementation input, compare them with the current project, and integrate them safely.
```

## 12. Completion report required after every task

```text
ANTIGRAVITY TASK REPORT

Task number and name:
Repository:
Local root:

Files created:
- ...

Files modified:
- ...

Files intentionally not changed:
- ...

Dependencies added/changed:
- ...

Commands executed:
- ...

Test results:
- ...

Build results:
- ...

Manual verification:
- ...

Known issues / blockers:
- ...

Git status:
- ...

Ready for commit?:
Yes / No, with reason.

Next task prerequisites:
- ...
```

## 13. Git checkpoint commands for the user

After a task is complete and checks pass, I will review and run:

```powershell
Set-Location "C:\MAIN_DRIVE\B\solargrid-ledger"
git status
git diff --check
git add -A
git diff --cached --name-only
git commit -m "feat: complete task NN - short description"
git push origin main
```

Replace `NN` and the description with the task number. Do not stage `.env` or secrets.

Useful checks:

```powershell
git remote -v
git branch --show-current
git status -sb
git log -5 --oneline
```

If Git says `nothing to commit`, check whether Antigravity saved files inside the correct project root.

## 14. First action — Task 01

Begin with read-only inspection, then Task 01 only:

- Add `.editorconfig` if missing.
- Add `.gitattributes` if missing.
- Safely merge useful ignore rules into `.gitignore`; do not overwrite it.
- Add `.env.example` templates only where missing and based on actual configuration needs.
- Create `docs/conventions.md`.
- Fix malformed README tables with targeted edits while preserving useful content.
- Confirm cross-platform line-ending behavior.
- Do not create application feature code in Task 01.

Report changed files and checks. Wait for approval before Task 02.

## 15. Final definition of done

The project is ready for university demonstration only when:

- Dashboard and meter monitoring work end-to-end.
- Marketplace browsing and listing workflows work end-to-end.
- Trade preview and atomic execution work with rollback and concurrency protection.
- Ledger is auditable and protected from ordinary edits.
- Frontend and backend follow the documented API contract.
- MySQL schema and seed scripts execute successfully.
- The app uses MySQL repositories through an explicit data-source setting.
- All required SQL coursework topics are covered by executable SQL files.
- Two or more views, one stored procedure, one UDF, transaction examples, and privilege examples exist and have been tested.
- Tests and manual verification are honestly documented.
- Setup works from a fresh clone.
- No secrets are committed.
- README and docs describe the actual implementation, not just planned work.

**Repository:** https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App

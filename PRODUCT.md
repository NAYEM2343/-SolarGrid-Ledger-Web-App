# Product — SolarGrid Ledger

<!-- impeccable:product-schema 1 -->

## Platform
web (dual-portal React + Vite frontend over Express REST API; optional MySQL 8.4 backend maintained separately)

## Users
- **Residents (`prosumer` & `consumer`):** Log daily meter readings, monitor verified solar surplus and CO₂ offset estimates, browse/filter/sort P2P listings, publish/edit/cancel eligible surplus listings (prosumers only), preview and execute atomic trades in demo Solar Credits (`SC`), and inspect an immutable personal ledger.
- **Grid Operators (`operator`):** Monitor grouped platform health, verify or reject pending meter readings, manage zone grid statuses (`online`/`degraded`/`offline`) and participant active/suspended access, review the system-wide append-only ledger and post audit-reasoned reversals, and analyze time-series/zone/aliased-participant reports.
- **CSE 384 Course Evaluators:** Inspect clean separation of concerns, atomic trade/idempotency safeguards, audit immutability, and role-scoped workflows.

## Active Routes
- `/login` — Dual-tab portal entry (Resident Portal / Admin Console) with passwordless course-demo sign-in.
- `/user/dashboard`, `/user/marketplace`, `/user/ledger`, `/user/impact` — Resident Portal.
- `/admin/overview`, `/admin/verifications`, `/admin/ledger`, `/admin/directory`, `/admin/analytics` — Admin Console.
- Legacy redirects: `/dashboard`, `/market`, `/marketplace`, `/ledger`, `/analytics`, `/analytics/reports`.

## Key Constraints
- **Data layer:** Frontend calls Express API exclusively over HTTP. All endpoints return `{ success, data, meta }` (or `{ success: false, error }`).
- **Demo identity:** `X-Demo-Participant-Id` is demonstration identity (not production auth); suspended accounts are rejected with `403 ACCOUNT_INACTIVE`, and `POST /api/readings` mandates identity.
- **Units:** Demo Solar Credits (`SC`), energy (`kWh`), power (`kW`), estimated CO₂ offset (`0.45 kg / kWh`).
- **Database boundary:** MySQL schema, SQL scripts, Docker init scripts, and MySQL repository code are owned separately by the database groupmate. See `README.md` for deferred database parity and verification tasks.

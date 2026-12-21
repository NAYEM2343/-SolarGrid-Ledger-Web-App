# SolarGrid Ledger

**Rooftop Solar Microgrid & Peer-to-Peer Energy Ledger**

SolarGrid Ledger is a CSE 384 database-course project that models
rooftop solar energy generation and consumption across microgrid zones,
supports peer-to-peer (P2P) energy listings and trades, and records
completed trades in an energy ledger.

> **Project status:** Frontend and backend are developed first using
> mock repositories. MySQL integration is a later phase. The application
> should remain usable without a database during the mock-data phase.

## Core Features

### 1. Energy Monitoring Dashboard

-   View energy generated, energy consumed, and net surplus.
-   Review zone-level energy summaries and recent meter readings.
-   Filter readings by zone and date range.
-   Record meter readings with input validation.
-   Display estimated CO₂ offset (0.45 kg per generated kWh, clearly
    labelled as an estimate).

### 2. Peer-to-Peer Energy Marketplace

-   Browse available energy listings.
-   Search and filter by seller, zone, price, and listing status.
-   Sort listings by price or recency.
-   Create and cancel eligible energy listings.

### 3. Trade Execution and Energy Ledger

-   Preview a trade before confirmation.
-   Validate buyer balance, listing availability, and requested
    quantity.
-   Execute a trade as one atomic operation: balances, listing
    quantity/status, and ledger entry must succeed or fail together.
-   Review trade history with buyer, seller, zone, quantity, price,
    amount, status, and timestamp.

### Additional: Analytics

-   Identify surplus-leading prosumers by zone.
-   Find prosumers with positive verified surplus but no active open
    listing.
-   Compare zone-wise completed trade count, energy traded, and
    settlement volume.

### Analytics & Reporting

-   Backend reporting endpoints under `/api/analytics` (`/energy`,
    `/trades`, `/activity`, `/zones`, `/participants`) and frontend page
    at `/analytics/reports`.
-   See [docs/analytics-reporting.md](docs/analytics-reporting.md) for
    endpoint contracts, counting rules, privacy, and MySQL guidance.
-   Verified commands:
    -   `cd backend && npm run test:analytics`
    -   `cd backend && npm test`
    -   `cd frontend && npx vitest run && npm run build`

Login, registration, and user management are not counted as the three
core graded features in the supplied project brief.

## Technology Stack

  -----------------------------------------------------------------------
  Layer                               Technology
  ----------------------------------- -----------------------------------
  Frontend                            React, Vite, JavaScript ES modules

  Backend                             Node.js, Express, JavaScript ES
                                      modules

  Later database integration          MySQL 8.4, `mysql2`, raw
                                      parameterized SQL

  Development data                    In-memory mock repositories

  Frontend routing                    React Router

  Validation / middleware             Backend validation; agreed
                                      middleware such as `cors`,
                                      `dotenv`, `helmet`, and `morgan`

  Testing                             Vitest and React Testing Library;
                                      Node test runner or Vitest +
                                      Supertest
  -----------------------------------------------------------------------

The frontend communicates with the Express API over HTTP. **The frontend
must never connect directly to MySQL.** The backend should use
repository interfaces so mock repositories can later be replaced by
MySQL repositories without rewriting the frontend.

## Repository Structure

``` text
solargrid-ledger/
├── README.md
├── .gitignore
├── .editorconfig
├── frontend/
│   ├── public/
│   │   ├── images/
│   │   └── icons/
│   └── src/
│       ├── app/
│       ├── assets/
│       ├── components/
│       │   ├── layout/
│       │   ├── common/
│       │   ├── data-display/
│       │   └── feedback/
│       ├── features/
│       │   ├── dashboard/
│       │   ├── marketplace/
│       │   ├── ledger/
│       │   └── analytics/
│       ├── services/
│       └── styles/
├── backend/
│   └── src/
│       ├── config/
│       ├── middleware/
│       ├── modules/
│       │   ├── zones/
│       │   ├── participants/
│       │   ├── readings/
│       │   ├── listings/
│       │   ├── trades/
│       │   └── analytics/
│       ├── repositories/
│       │   ├── mock/
│       │   └── mysql/
│       ├── shared/
│       └── tests/
├── database/
│   ├── tables/
│   ├── seed/
│   ├── programmable/
│   └── queries/
├── docs/
└── scripts/
```

## Database Design (Later Phase)

The planned relational schema contains five normalized tables:

  -----------------------------------------------------------------------
  Table                               Purpose
  ----------------------------------- -----------------------------------
  `microgrid_zones`                   Microgrid zone details, location,
                                      capacity, and grid status

  `participants`                      Prosumer, consumer, and operator
                                      information; wallet balance

  `meter_readings`                    Generated/consumed kWh, timestamp,
                                      battery state of charge,
                                      verification status

  `energy_listings`                   Energy offered for sale, remaining
                                      quantity, price, status, and expiry

  `energy_ledger`                     Completed/reversed/disputed trades
                                      and settlement details
  -----------------------------------------------------------------------

The database phase must use MySQL and raw SQL, with appropriate primary
keys, foreign keys, `NOT NULL`, `UNIQUE`, `CHECK`, and `DEFAULT`
constraints. The team must confirm the final schema and column
definitions before implementing the MySQL adapter.

### Required Database Coursework

The supplied project brief requires the project to demonstrate:

-   CRUD operations: `INSERT`, `UPDATE`, `DELETE`, and `SELECT`.
-   Filtering and ordering: `WHERE`, `ORDER BY`, and `DISTINCT`.
-   Aggregates: `COUNT`, `SUM`, `AVG`, `MIN`, and `MAX`, with `GROUP BY`
    and `HAVING`.
-   Set and nested queries: `UNION`, `IN`, `EXISTS`, and `NOT EXISTS`.
-   Multi-table `JOIN`s, string functions, and `LIKE` search.
-   At least two views, one stored procedure, and one user-defined
    function.
-   Transaction handling with `COMMIT` and `ROLLBACK`.
-   Database security demonstration using `CREATE USER`, `GRANT`, and
    `REVOKE`.

These SQL features must be connected to actual application pages/actions
where applicable; unused standalone scripts are not sufficient evidence
of integration.

## API Reference (Implemented)

Base path: `/api`. Requests and responses use JSON. Dates use ISO 8601 strings (UTC).

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | API liveness check |
| `GET` | `/health/ready` | Readiness check (distinguishes `mock` vs live MySQL connectivity) |
| `GET` | `/api/zones` | List microgrid zones |
| `GET` | `/api/zones/summary` | Zone-level energy summary (`zoneId`, `from`, `to`, `status`) |
| `GET` | `/api/participants` | Search/list participants (`role`, `zoneId`, `q`, `page`, `limit`) |
| `GET` | `/api/participants/:id/listing-capacity` | Verified surplus, committed kWh, and available listable kWh |
| `GET` | `/api/readings` | List readings with filters and pagination |
| `POST` | `/api/readings` | Create a meter reading (starts `unverified`) |
| `PATCH` | `/api/readings/:id/verify` | Verify an unverified reading (demo identity required, operator only) |
| `DELETE` | `/api/readings/:id` | Delete an unverified reading (demo identity required, owner or operator only) |
| `GET` | `/api/listings` | Search/filter/sort energy listings |
| `GET` | `/api/listings/:id` | Retrieve a single listing detail |
| `POST` | `/api/listings` | Create an energy listing (demo identity required, prosumer only) |
| `PATCH` | `/api/listings/:id` | Edit an open listing (demo identity required, seller only) |
| `PATCH` | `/api/listings/:id/cancel` | Cancel an eligible open listing (demo identity required, seller only) |
| `POST` | `/api/trades/quote` | Preview a trade quote with server-derived pricing |
| `POST` | `/api/trades` | Execute a P2P trade atomically (`Idempotency-Key` required) |
| `POST` | `/api/trades/execute` | Alias for `POST /api/trades` |
| `GET` | `/api/trades` | List completed/reversed trades for the acting participant (or all for operator) |
| `GET` | `/api/trades/:tradeId` | Retrieve a single trade detail |
| `POST` | `/api/trades/:tradeId/reverse` | Append-only trade reversal (operator only, requires `reason`) |
| `GET` | `/api/ledger` | Paginated append-only ledger entries and personal summary |
| `POST` | `/api/ledger/:entryId/reverse` | Alias for appending a `REVERSAL` row for a ledger entry (operator only) |
| `GET` | `/api/analytics/energy` | Period energy totals (`from`, `to`, `groupBy`, `zoneId`) |
| `GET` | `/api/analytics/trades` | Period completed trades and weighted average price |
| `GET` | `/api/analytics/activity` | Listing creation activity and listing/trade status summaries |
| `GET` | `/api/analytics/zones` | Zone-wise comparison (no double counting) |
| `GET` | `/api/analytics/participants` | Aliased participant summary (role-scoped PII protection) |

### Response Format

Successful response:

``` json
{
  "success": true,
  "data": {},
  "meta": {}
}
```

Error response:

``` json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": []
  }
}
```

Use appropriate HTTP status codes consistently: `200` for successful
reads/updates, `201` for creation, `400` for malformed input, `404` for
missing resources, `409` for business-rule conflicts, `422` for
validation failures if adopted consistently, and `500` for unexpected
server errors.

**Trade security rule:** The backend must derive the seller, price,
total amount, wallet effects, and remaining listing quantity from
trusted server-side data. Do not trust client-submitted totals, seller
IDs, balances, listing status, or remaining quantity.

## Development Roadmap

1.  **Foundation:** repository conventions, documentation, environment
    templates, app shell, routing, and design system.
2.  **Frontend:** dashboard, marketplace, ledger, analytics, and
    reusable responsive components using fixture data.
3.  **Backend:** Express foundation, validation, service layer, API
    routes, and mock repositories.
4.  **Integration:** connect React to the API and test complete user
    journeys with mock data.
5.  **Database handoff:** implement MySQL repositories using
    parameterized raw SQL and connect the required SQL objects.
6.  **Final verification:** test the core flows, SQL requirements,
    security, and report evidence.

Build one small module at a time. Review each change, run its acceptance
checks, and commit accepted work before moving to the next module.

## Running the Project

Requires Node.js 18 or newer. Run the two apps in separate terminals.

``` bash
# Backend (http://localhost:5000)
cd backend
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm install
npm run dev

# Frontend (http://localhost:5173)
cd frontend
cp .env.example .env        # sets VITE_API_BASE_URL=http://localhost:5000
npm install
npm run dev
```

Open <http://localhost:5173/dashboard>. Use `localhost`, not `127.0.0.1`:
the backend only allows the origin in `CORS_ORIGIN`.

Tests: `npm test` inside `backend/` and inside `frontend/`.
Dashboard API reference: `docs/api-dashboard.md`.
Marketplace API reference: `docs/api-marketplace.md` (open `/marketplace`;
pick a demo participant to create, edit or cancel listings).

Typical development arrangement:

-   Frontend: Vite development server.
-   Backend: Express development server.
-   Frontend API base URL: `VITE_API_BASE_URL`.
-   Backend configuration: values stored in a local `backend/.env` file
    and documented by `backend/.env.example`.

Do not commit `.env` files, database passwords, API keys, or other
secrets. Keep `.env.example` limited to variable names and safe
placeholder values.

## Team and Git Workflow

The database work is divided among five members, with each member owning
at least one table and contributing their SQL work through a separate
Git branch. Use pull requests to review and merge work into `main`.
Merge table/schema work in foreign-key dependency order after checking
the final schema.

Suggested branch pattern:

``` bash
git switch -c db/m1-zones
```

Suggested commit pattern:

``` bash
git add .
git commit -m "feat(db): create microgrid_zones schema and constraints"
git commit -m "feat(db): add sample seed records"
git commit -m "feat(db): add queries and programmable objects"
```

Make each commit separately after staging the relevant files; do not
create all three commits from one unchanged staging area.

## Important Design Checks

-   Aggregate meter readings before joining other one-to-many
    relationships in zone summaries to avoid multiplying totals.
-   Confirm whether the CO₂ function should include only verified
    readings.
-   Keep the trade procedure's parameter contract aligned with the API:
    buyer ID and requested kWh are supplied; seller and price are
    derived from the listing.
-   Define the participant profile response fields before implementing
    it.
-   Verify the chosen cloud MySQL provider supports the required MySQL
    version, stored procedures, and privilege operations at deployment
    time.
-   A mock trade is a course demonstration, not real financial or
    physical energy settlement.

## Project Definition of Done

-   The application runs locally without MySQL during the mock phase.
-   Dashboard, marketplace, and ledger core user journeys work with mock
    data.
-   Analytics displays all three planned analysis sections.
-   Frontend and backend follow the documented API contract.
-   Backend validation prevents invalid readings, listings, and trades.
-   A failed trade leaves no partial changes to balances, listings, or
    ledger.
-   The required SQL coursework features are implemented and
    demonstrated in the database phase.
-   A fresh clone can be run using verified instructions in this README.
-   No secrets are committed to the public repository.

## Academic Note

This project is developed for coursework and demonstration. Sample
participants, readings, listings, and trades should be fictional. Energy
and CO₂ figures are estimates unless independently verified.

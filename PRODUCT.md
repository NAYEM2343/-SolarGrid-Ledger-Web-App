# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (dual audience):**
  - **Prosumers, consumers, and microgrid zone operators** monitoring rooftop solar generation/consumption, browsing and managing peer-to-peer (P2P) energy listings, executing trades, and inspecting settlement ledger records.
  - **Coursework evaluators and instructors (CSE 384)** reviewing live demos to verify end-to-end atomic trades, relational constraints, SQL-backed analytics, and data integrity.

## Product Purpose

SolarGrid Ledger models rooftop solar energy generation and consumption across microgrid zones, enables peer-to-peer energy listings and atomic trades, and records settlements in an auditable energy ledger. Success means both realistic, trustworthy microgrid workflows for participants and clear, verifiable demonstrations of the underlying database-backed operations.

## Positioning

Combines energy monitoring, a P2P energy marketplace, atomic trade settlement, and analytics reporting in a single repository-abstracted React + Express application designed to run seamlessly on mock data during development and switch to raw parameterized MySQL 8.4 SQL without rewriting the frontend.

## Operating Context

- **Primary environment:** Desktop and laptop screens for live coursework demonstrations, side-by-side table inspection, and multi-filter monitoring.
- **Core routes:**
  - `/dashboard` — Energy monitoring summary, zone-level summaries, filterable meter readings, and validated reading submission.
  - `/marketplace` (plus `/marketplace/new`, `/marketplace/:id`, `/marketplace/:id/edit`) — Searchable, filterable, sortable P2P energy listings, listing lifecycle actions, and trade preview/execution.
  - `/ledger` — Energy ledger and trade history with buyer, seller, zone, quantity, price, amount, status, and timestamp.
  - `/analytics/reports` — Reporting endpoints (`/api/analytics/energy`, `/trades`, `/activity`, `/zones`, `/participants`) plus surplus leaders, unlisted surplus, and zone revenue/settlement comparisons.
- **Runtime:** Frontend on Vite (`http://localhost:5173`), backend on Express (`http://localhost:5000`); must use `localhost` for CORS.

## Capabilities and Constraints

- **Data layer abstraction:** Frontend communicates strictly with the Express API over HTTP and never connects directly to MySQL. Backend repositories swap between in-memory mock data and MySQL (`mysql2` raw parameterized SQL).
- **Trade security rule:** Seller, price, total amount, wallet effects, and remaining listing quantity are derived server-side from trusted data. Atomic trades must leave no partial changes on failure.
- **Demo identity:** Uses `X-Demo-Participant-Id` (demo participant selector bar) solely for coursework demonstration; login, registration, and real authentication are out of scope for this phase.
- **API response shapes:** Standard `{ success, data, meta }` / `{ success: false, error }` envelope across most endpoints; trade/ledger endpoints preserve legacy bare JSON success shapes (`{ quote }`, `{ trade, replayed }`, `{ trades }`, `{ entries }`) for backward compatibility.
- **Coursework scope:** Demonstrates CRUD, filtering/ordering, aggregates (`COUNT`, `SUM`, `AVG`, `MIN`, `MAX`, `GROUP BY`, `HAVING`), set/nested queries, multi-table `JOIN`s, views, stored procedures, UDFs, transactions (`COMMIT`/`ROLLBACK`), and DB privileges.
- **Known open/unverified items:**
  - Live MySQL 8.4 execution of schema, seed, programmable objects, and concurrency/rollback tests has not yet been run in this local environment (MySQL 8.0 only; MySQL repositories are currently unit-tested with mocked pools).
  - Confirmation of whether the CO₂ calculation function should include only verified readings remains noted as a design check in `README.md`.

## Brand Commitments

- **Product name:** SolarGrid Ledger (*Rooftop Solar Microgrid & Peer-to-Peer Energy Ledger*).
- **Honesty and labeling:** Keep accurate inline labels for estimated CO₂ offset (`0.45 kg` per generated kWh, explicitly marked as an estimate), demo identity selection, and fictional/course-demo settlement data—clear enough for evaluators without cluttering core workflows.

## Evidence on Hand

- `README.md` — Project overview, API contract plan, coursework SQL checklist, and development roadmap.
- `docs/API_CONTRACT.md`, `docs/api-dashboard.md`, `docs/api-marketplace.md`, `docs/analytics-reporting.md`, `docs/task-08-trade-ledger.md` — Feature and endpoint contracts.
- `docs/DATABASE_SCHEMA.md`, `docs/COURSEWORK_SQL_COVERAGE.md`, `docs/DEMO_SCRIPT.md`, `docs/TESTING_AND_LIMITATIONS.md` — Schema, SQL coverage, demo walkthrough, and test/limitation status.
- Automated tests: backend Vitest (`npm test`), backend analytics Node tests (`npm run test:analytics`), frontend Vitest (`npm test`), and frontend Vite build (`npm run build`).
- **Absent / must not fabricate:** No real financial settlements, no live physical meter telemetry, no real user accounts/testimonials, and no verified live MySQL 8.4 benchmark results.

## Product Principles

1. **Dual clarity (product + verification):** Every screen should feel coherent for a real microgrid participant while keeping state, calculations, and outcomes transparent for coursework verification.
2. **Trust through server-side truth:** Never hide or misrepresent validation, balance, availability, or atomic trade outcomes; surface exact states cleanly.
3. **Calm, accurate honesty:** Label estimates (CO₂ offset), demo identities, and fictional data inline where relevant without overwhelming active workflows with intrusive banners.
4. **Desktop data readability first:** Prioritize scannable tables, legible numbers, and clear hierarchy on laptop and desktop demo viewports.

## Accessibility & Inclusion

- Prioritize desktop and laptop screen clarity for live demonstrations and dense data tables.

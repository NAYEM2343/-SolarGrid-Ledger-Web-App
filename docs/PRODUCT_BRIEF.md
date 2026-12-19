# SolarGrid Ledger — Product Brief

Repository: https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App
Status: Task 02 specification. Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [API_CONTRACT.md](API_CONTRACT.md), [DATA_MODEL.md](DATA_MODEL.md), [DECISIONS.md](DECISIONS.md). Earlier context: [architecture/00-master-plan.md](architecture/00-master-plan.md), [conventions.md](conventions.md).

> Academic note: SolarGrid Ledger is a CSE 384 database-course demonstration. All participants, readings, listings, trades and balances are fictional. "Solar Credits" are demo points, not money. Energy and CO₂ figures are estimates.

---

## 1. Purpose and scope

SolarGrid Ledger models a rooftop-solar microgrid. Households (prosumers) record how much energy they generate and consume, offer surplus energy for sale, and other participants buy it peer to peer. Every completed sale is written to an auditable, append-only ledger.

### 1.1 The three graded features

| # | Feature | One-line description |
|---|---|---|
| F1 | Energy dashboard and meter monitoring | Generated / consumed / net-surplus figures, zone summaries, filterable readings, validated reading entry, CO₂ estimate. |
| F2 | P2P energy marketplace | Browse, search, filter and sort energy listings; create and cancel listings. |
| F3 | Atomic trade execution and energy ledger | Preview, confirm and execute a trade as one all-or-nothing operation; browse the immutable ledger. |

Analytics (surplus leaders, unlisted surplus, zone revenue) is an additional feature that exists mainly to demonstrate required SQL constructs.

### 1.2 In scope

- Dashboard, marketplace, trade and ledger user journeys for a demo audience.
- A lightweight "acting as" identity (no passwords). See §2.
- Mock-repository operation first; MySQL 8.4 later behind the same API.
- Required SQL coursework (views, a stored procedure, a user-defined function, transactions, GRANT/REVOKE) wired to real application actions.

### 1.3 Out of scope (v1)

Real login/registration/password management, real payments, top-ups or withdrawals, physical meter integration, forecasting, notifications, multi-currency, trading fees, disputes workflow (see D-009 in DECISIONS.md), mobile app, internationalisation.

---

## 2. Roles and permissions

### 2.1 Roles

Each participant has exactly one role, stored in `participants.role`.

| Role | Meaning | Can buy | Can sell |
|---|---|---|---|
| `PROSUMER` | Has rooftop solar (has `installed_capacity_kw`). Produces and consumes. | Yes | Yes |
| `CONSUMER` | Consumes only; no generation. | Yes | No |
| `OPERATOR` | Microgrid administrator for the demo. | No | No |

"Participant" in casual speech means PROSUMER or CONSUMER. "Administrator" means OPERATOR.

### 2.2 Demo identity ("acting as")

There is no authentication. The frontend shows an **Acting as** selector populated from `GET /api/participants`. The chosen participant's id is sent on every request in the header `X-Participant-Id`. The backend loads that participant and treats it as the *actor*. All ownership and role checks use the actor, never an id supplied in a body.

This is a **demonstration convenience, not a security control**: anyone can send any id. The limitation must be stated in the README and the final report. It must not be described as authentication.

### 2.3 Permission matrix

| Capability | PROSUMER | CONSUMER | OPERATOR |
|---|---|---|---|
| View zones and zone summaries | ✔ | ✔ | ✔ |
| View marketplace listings and listing detail | ✔ | ✔ | ✔ |
| View own dashboard, readings, profile | ✔ | ✔ | ✔ |
| View other participants' readings or profile | ✘ | ✘ | ✔ |
| Record a reading for self | ✔ | ✘ (no meter generation; consumption-only allowed, see note) | ✔ |
| Record a reading for another participant | ✘ | ✘ | ✔ |
| Verify or reject a reading | ✘ | ✘ | ✔ |
| Delete a reading (only while PENDING or REJECTED) | own | own | any |
| Create a listing | ✔ | ✘ | ✘ |
| Cancel a listing | own | ✘ | any |
| Preview / execute a trade | ✔ | ✔ | ✘ |
| View ledger | own entries | own entries | all |
| Reverse a ledger entry (stretch) | ✘ | ✘ | ✔ |
| View analytics | ✘ | ✘ | ✔ |
| Run listing-expiry maintenance | ✘ | ✘ | ✔ |

Note: a CONSUMER may record readings with `generatedKwh = "0.000"` and a positive `consumedKwh`, because consumption monitoring applies to everyone.

---

## 3. Domain terminology and units

| Term | Definition |
|---|---|
| **kWh** | Kilowatt-hour; the only energy unit. Stored and transmitted with exactly 3 decimal places (`"12.500"`). |
| **Zone** | A microgrid zone (`microgrid_zones`). Participants belong to exactly one zone. Has a nominal capacity in kW and a grid status. |
| **Reading** | One hourly meter record for one participant: generated kWh, consumed kWh, optional battery state of charge, and a verification status. |
| **Interval** | A complete, hour-aligned UTC hour (`interval_start` has minute = second = 0). A participant has at most one reading per interval. |
| **Net surplus** | generated − consumed, summed over **VERIFIED** readings only. May be negative. |
| **Listable surplus** | Verified net surplus minus energy already sold minus energy currently offered in active listings, floored at 0. This is the maximum a seller may newly list. |
| **Listing** | An offer to sell a quantity of energy at a price per kWh until an expiry time. |
| **Quantity / Remaining / Sold** | `quantity_kwh` is the original size (immutable). `remaining_kwh` is what is still for sale. Sold = quantity − remaining (derived, never stored). |
| **Available quantity** | `remaining_kwh` of a listing whose effective status is OPEN or PARTIALLY_FILLED. |
| **Trade** | A purchase of some quantity from one listing by one buyer. |
| **Ledger entry** | An append-only row in `energy_ledger`: a completed TRADE or a REVERSAL. |
| **Solar Credit (SC)** | The demo currency. Wallet balances and trade totals are in SC. |
| **Actor** | The participant identified by `X-Participant-Id`. |
| **Idempotency key** | A client-generated token that makes a trade submission safe to retry. |

### 3.1 Credit model

- Currency: **Solar Credit (SC)**, display symbol `SC`, 2 decimal places (`"12.50"`). It has no real-money value.
- **A listing price is per kWh**: `price_per_kwh` is SC per kWh, 2 decimal places, range 0.01–1000.00.
- **Trade total** = `ROUND(quantity_kwh × price_per_kwh, 2)`, rounding half away from zero. Example: 1.500 kWh × 2.50 SC/kWh = 3.75 SC; 0.333 kWh × 2.50 = 0.8325 → 0.83 SC.
- Each participant has a wallet balance (never negative). Balances are seeded; there is **no top-up, withdrawal or fee**. Balances change only through trades (and reversals).
- The same rounding rule is used in the preview, the execute operation, the MySQL function that computes totals, and the ledger check constraint.

---

## 4. User journeys

Common conventions: every screen shows the acting participant; loading, empty and error states are required; validation errors appear next to the field; monetary/energy values are formatted for display only and are never computed authoritatively in the browser.

### 4.1 Dashboard and meter monitoring (F1)

**J-D1 View the dashboard.**
1. User selects "Acting as" (or the previously selected participant is restored).
2. Dashboard loads KPI cards: generated kWh, consumed kWh, net surplus kWh, CO₂ offset estimate (labelled *estimate*), wallet balance, pending-reading count. A PARTICIPANT sees their own figures; an OPERATOR sees microgrid-wide figures.
3. A zone summary table shows each zone's verified generated/consumed/net totals, participant count, grid status and CO₂ estimate.
4. A recent-readings table shows the latest readings with a verification badge.

**J-D2 Filter readings.** User chooses a zone and/or a date range (From inclusive, To exclusive) and optionally a verification status. The table, pagination and the readings summary update together. An empty result shows an empty state, not an error. Invalid ranges (From ≥ To) show a field error.

**J-D3 Record a reading.**
1. User opens "Record reading". An OPERATOR also picks a participant; a PARTICIPANT records for self.
2. Fields: interval start (hour picker), generated kWh, consumed kWh, battery state of charge % (optional).
3. Submit → reading is created with status PENDING and appears in the table.
4. Error paths: duplicate interval → "A reading for this hour already exists" (409); future or incomplete hour, negative or over-limit values, wrong decimal places → field errors (422); generation above installed capacity → field error.

**J-D4 Verify a reading (OPERATOR).** Operator filters PENDING readings, marks each VERIFIED or REJECTED. A verified reading is final and affects summaries, CO₂ and listable surplus. A pending or rejected reading may be deleted by its owner or an operator.

### 4.2 Marketplace (F2)

**J-M1 Browse, search and filter.** Listing cards/table show seller, zone, price per kWh, remaining kWh, expiry and status. Default view: available listings (OPEN + PARTIALLY_FILLED, not expired). Controls: seller-name search, zone, price range, status, sort (price low→high, price high→low, newest, oldest), pagination.

**J-M2 Listing detail.** Shows quantity, remaining, sold, price, expiry, seller and zone, with a **Buy** action for eligible actors.

**J-M3 Create a listing (PROSUMER).**
1. User opens "Sell energy". The form displays the seller's current listable surplus.
2. Fields: quantity kWh, price per kWh (SC), expiry (between 5 minutes and 30 days from now).
3. Submit → listing is OPEN with `remaining = quantity`.
4. Errors: quantity above listable surplus (409 INSUFFICIENT_SURPLUS), zone offline (409 ZONE_OFFLINE), field errors (422), non-prosumer (403).

**J-M4 Cancel a listing.** The owner (or an operator) cancels an OPEN or PARTIALLY_FILLED listing. Already-sold energy stays sold; the unsold remainder is withdrawn. Filled, expired or already-cancelled listings cannot be cancelled (409 LISTING_NOT_AVAILABLE).

### 4.3 Trade execution (F3)

**J-T1 Preview, confirm, execute.**
1. From a listing the buyer enters a quantity (3 decimals).
2. **Preview** (`POST /api/trades/preview`) returns seller, unit price, server-computed total, balance before/after and a list of blockers. If `canExecute` is false, the reasons are shown and Confirm is disabled.
3. On Confirm, the client generates an idempotency key (once per confirmation dialog) and calls **Execute**.
4. Success → receipt showing ledger reference, quantity, price, total and new balance; the listing's remaining quantity and status update.

**J-T2 Failure paths (no partial changes).** Each of these returns an error, changes nothing, and refreshes the listing and balance on screen: insufficient balance, quantity above remaining, listing expired/cancelled/filled, buying own listing, seller zone offline, concurrent purchase took the energy first.

**J-T3 Retry and double-click.** Re-submitting with the same idempotency key and the same body returns the original result (`meta.idempotentReplay = true`) and never creates a second trade. The same key with a different body is rejected (409 IDEMPOTENCY_CONFLICT). The Confirm button is disabled while a request is in flight.

### 4.4 Ledger (F3)

**J-L1 View history.** A PARTICIPANT sees entries where they are buyer or seller; an OPERATOR sees all. Columns: reference, time, buyer, seller, zone, quantity, unit price, total, status. Filters: role (as buyer/as seller), zone, date range, status. Sorted newest first, paginated.

**J-L2 Entry detail.** Shows all fields and, if present, the linked reversal.

**J-L3 Reverse an entry (stretch, OPERATOR).** Operator supplies a reason; a new REVERSAL entry is appended and wallets are adjusted. The original row is never modified. Marked *stretch*: build only after the core flows are verified.

---

## 5. Business rules (summary)

Full rules are in [DATA_MODEL.md](DATA_MODEL.md) §6 and [ARCHITECTURE.md](ARCHITECTURE.md) §8. Headlines:

1. **Reading rules.** One reading per participant per complete UTC hour; non-negative kWh with ≤ 3 decimals; generation cannot exceed `installed_capacity_kw × 1 h`; only VERIFIED readings count toward surplus, summaries and CO₂.
2. **Listing quantity.** `0 < quantity ≤ 100000.000 kWh`; `quantity ≤ listable surplus` at creation, enforced under a seller lock.
3. **Listing lifecycle.** `OPEN → PARTIALLY_FILLED → FILLED`; `OPEN/PARTIALLY_FILLED → CANCELLED`; `OPEN/PARTIALLY_FILLED → EXPIRED`. FILLED, CANCELLED and EXPIRED are terminal. Expiry is evaluated against `expires_at` at read and trade time (effective status).
4. **Trade validation.** Buyer is an active PROSUMER/CONSUMER and not the seller; listing exists and is available and unexpired; seller is active and their zone is not OFFLINE; `0.001 ≤ quantity ≤ remaining`; buyer balance ≥ server-computed total.
5. **Ledger immutability.** Ledger rows are only inserted. Corrections are new REVERSAL rows. The application database user has no UPDATE or DELETE privilege on the ledger.
6. **Cancelled and failed trades.** Cancelling a listing never touches the ledger. A failed trade writes nothing to any table (it is logged by the application only).
7. **Trusted server data.** Seller, price, total, balances and remaining quantity always come from the server.

---

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Responsiveness | Usable from 360 px width up; tables degrade to cards or scroll containers. |
| Accessibility | Labelled form controls, keyboard operable dialogs, sufficient contrast, status not conveyed by colour alone. |
| Correctness | A failed trade leaves balances, listing and ledger exactly as before. No overselling under concurrent buyers. |
| Run anywhere | Runs locally with no database in mock mode. A fresh clone runs from verified README commands. |
| Security | No secrets committed; parameterized SQL only; strict input validation; least-privilege DB users. |
| Performance | List endpoints paginated (default 20, max 100); indexes defined for every filter used by the UI. |
| Observability | Every response carries `X-Request-Id`; errors are logged with that id. |

---

## 7. Demo script (for assessment)

1. Select an OPERATOR → dashboard shows zone summaries; verify two pending readings; totals update.
2. Switch to a PROSUMER → record a reading; try the same hour again (duplicate error).
3. Create a listing; show the surplus-limit rejection for an oversized quantity.
4. Switch to a CONSUMER → search/filter/sort the marketplace; preview a trade; confirm; see the receipt.
5. Attempt an overspend and an over-quantity buy (clean rejections, nothing changed).
6. Double-submit the same confirmation (single ledger row).
7. Show the ledger as buyer, as seller, and as OPERATOR; show analytics.
8. (Database phase) Show the stored procedure, views, function, GRANT/REVOKE and the ledger privilege restriction.

---

## 8. Acceptance criteria

IDs are referenced by test names in later tasks.

### 8.1 Feature 1 — Dashboard and meter monitoring

| ID | Criterion |
|---|---|
| AC-D1 | The dashboard shows generated, consumed and net-surplus kWh and a CO₂ estimate labelled as an estimate (0.45 kg per verified generated kWh). |
| AC-D2 | Totals count **VERIFIED** readings only; PENDING and REJECTED readings are excluded and a pending count is shown. |
| AC-D3 | Zone summaries show per-zone generated, consumed, net, participant count and grid status, and the totals are not multiplied by joins (verified by a test with ≥ 2 participants per zone). |
| AC-D4 | Readings can be filtered by zone, date range (From inclusive / To exclusive) and verification status; results are paginated and sorted newest first. |
| AC-D5 | Creating a reading validates: participant exists and actor is allowed; complete hour-aligned past interval; non-negative kWh with ≤ 3 decimals; generation ≤ installed capacity × 1 h; battery 0–100. Each violation returns 422 with a per-field detail. |
| AC-D6 | A second reading for the same participant and interval is rejected with 409 `DUPLICATE_READING` and creates nothing. |
| AC-D7 | An operator can verify or reject a PENDING reading; a verified reading cannot change status; PENDING/REJECTED readings can be deleted, VERIFIED cannot. |
| AC-D8 | The page has loading, empty and error states and works at 360 px width. |

### 8.2 Feature 2 — P2P marketplace

| ID | Criterion |
|---|---|
| AC-M1 | The marketplace lists available listings by default and supports search by seller name, zone, price range, status and sort by price or recency, with pagination. |
| AC-M2 | Expired listings never appear as available and cannot be traded, even if their stored status has not been updated yet. |
| AC-M3 | A PROSUMER can create a listing with valid quantity, price and expiry; the new listing is OPEN with remaining = quantity. |
| AC-M4 | Creation is rejected (409 `INSUFFICIENT_SURPLUS`) when quantity exceeds listable surplus, including when two creations race. |
| AC-M5 | Non-prosumers receive 403; operators and consumers cannot create listings; invalid fields return 422. |
| AC-M6 | The owner or an operator can cancel an OPEN/PARTIALLY_FILLED listing; the status becomes CANCELLED, sold quantity is preserved, and no ledger row is created or changed. |
| AC-M7 | Cancelling a FILLED, EXPIRED or CANCELLED listing returns 409 `LISTING_NOT_AVAILABLE`; another participant's listing returns 403. |

### 8.3 Feature 3 — Atomic trade and ledger

| ID | Criterion |
|---|---|
| AC-T1 | Preview returns the server-computed total, balance after, remaining after and a `canExecute` flag with blocker codes, and writes nothing. |
| AC-T2 | Execute debits the buyer, credits the seller, decrements the listing and inserts one ledger row as a single atomic operation. |
| AC-T3 | Execute rejects: insufficient balance, quantity above remaining, expired/cancelled/filled listing, self-trade, offline zone, and non-trading roles — each with the documented code, and with **no** change to any balance, listing or ledger row. |
| AC-T4 | A forced failure at each step of the operation (test hook) leaves all tables unchanged. |
| AC-T5 | N concurrent buyers (N ≥ 10) competing for a listing never sell more than its remaining quantity and never drive a wallet negative. |
| AC-T6 | Repeating a request with the same `Idempotency-Key` and body returns the original entry without a second ledger row; the same key with a different body returns 409 `IDEMPOTENCY_CONFLICT`. |
| AC-T7 | Total = `ROUND(quantity × price, 2)` half away from zero and is identical in preview, execute, ledger and (later) SQL. |
| AC-T8 | A client cannot influence seller, unit price, total or balances: unknown body fields are rejected with 422. |
| AC-T9 | After any sequence of trades, wallet balances reconcile with the ledger and each listing's sold quantity equals its ledger quantity (invariants I1–I2 in DATA_MODEL.md). |
| AC-L1 | The ledger shows buyer, seller, zone, quantity, unit price, total, status and timestamp, newest first, paginated. |
| AC-L2 | A participant sees only entries where they are buyer or seller; an operator sees all; filters by role, zone, date range and status work. |
| AC-L3 | There is no endpoint or code path that updates or deletes a ledger row (and, in MySQL, the application user lacks those privileges). |

### 8.4 Analytics (supporting)

| ID | Criterion |
|---|---|
| AC-A1 | Surplus leaders: top-N prosumers per zone by verified net surplus. |
| AC-A2 | Unlisted surplus: prosumers with positive verified net surplus and no active listing. |
| AC-A3 | Zone revenue: per zone, count, energy and settlement volume of completed, non-reversed trades. |

---

## 9. Definition of done for this specification

- The five documents are committed and mutually consistent (ids, endpoint names, error codes, constants).
- Open questions in DECISIONS.md §3 are answered or explicitly accepted as defaults before Task 03 begins.

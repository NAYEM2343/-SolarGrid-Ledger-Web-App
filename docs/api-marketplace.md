# Marketplace API (Task 07)

Base path `/api`. Envelopes, dates and kWh rules are the same as in
[`api-dashboard.md`](api-dashboard.md). Prices are in **credits per kWh**
(demonstration currency, at most 2 decimals). Responses from the mock
repository carry `meta.isDemoData: true`.

## Demonstration identity (no authentication yet)

Write endpoints need the header `X-Demo-Participant-Id: <participant id>`.
**This is not authentication**: anyone can send any id. The server only treats
the named participant as the actor, then enforces ownership and business rules
from its own records. Reads accept the header optionally, so each listing can
say what that participant may do (`actions`).

| Situation | Response |
| --- | --- |
| Header missing on POST/PATCH | 401 `DEMO_IDENTITY_REQUIRED` |
| Header malformed or unknown participant | 401 `DEMO_IDENTITY_INVALID` |
| Participant is not the seller / not a prosumer | 403 `FORBIDDEN` |

Real authentication later replaces `middleware/demoIdentity.js`; services only
read `req.actor`.

## Endpoints

| Method | Path | Identity | Purpose |
| --- | --- | --- | --- |
| GET | `/api/listings` | optional | Browse, search, filter, sort, paginate |
| GET | `/api/listings/:id` | optional | Listing details |
| POST | `/api/listings` | required | Create a listing (201) |
| PATCH | `/api/listings/:id` | required | Edit an open listing (seller only) |
| PATCH | `/api/listings/:id/cancel` | required | Cancel an open listing (seller only) |
| GET | `/api/participants` | none | List participants (`role`, `zoneId`, `q`, `page`, `limit`) |
| GET | `/api/participants/:id/listing-capacity` | none | Energy the participant may still offer |

### `GET /api/listings` query

`zoneId`, `sellerId` (positive ints), `status` (`open|filled|cancelled|expired`),
`minKwh`/`maxKwh` (filter the **remaining** kWh, inclusive, 0 to 10000, 3 decimals),
`minPrice`/`maxPrice` (inclusive, 0 to 1000, 2 decimals), `q` (seller-name
search, case-insensitive, at most 100 characters), `sort`
(`newest` default, `price_asc`, `price_desc`, `quantity_asc`, `quantity_desc`,
`expiry_soonest`), `page` (default 1), `limit` (default 20, max 100).
Unknown, repeated, empty or malformed parameters return 400 `VALIDATION_ERROR`
listing every problem; inverted ranges are rejected; unknown zone or seller is
simply an empty result. Meta: `page, limit, total, totalPages, sort, filters,
unit, currency, actingAs, dataSource, isDemoData`.

### Listing object

```json
{
  "id": 2,
  "seller": { "id": 1, "name": "Amina Rahman", "role": "prosumer" },
  "zone": { "id": 1, "name": "Riverside Cluster" },
  "quantityKwh": 25, "remainingKwh": 10, "soldKwh": 15,
  "pricePerKwh": 9.25, "remainingValue": 92.5,
  "status": "open",
  "createdAt": "...", "updatedAt": "...", "expiresAt": "...",
  "actions": { "canEdit": false, "canCancel": false }
}
```

`remainingValue` (= `remainingKwh` x `pricePerKwh`, in whole cents) and
`actions` are computed by the server. **A client-supplied total is never
accepted or used.**

### Create / edit body

Create: `quantityKwh` (0.001 to 10000, 3 decimals), `pricePerKwh` (0.01 to 1000,
2 decimals), optional `expiresAt` (ISO 8601 with time zone, in the future and
within 30 days; default 7 days). Edit: any of the same fields, at least one.
These are rejected with 400 (`Not accepted: this value is set by the server.`):
`id, sellerId, participantId, seller, zoneId, zone, remainingKwh, soldKwh,
status, total, totalPrice, totalValue, totalAmount, remainingValue, amount,
currency, createdAt, updatedAt, actions`. The seller is the acting participant;
the zone comes from that participant's record.

## Lifecycle rules (enforced on the server)

```
open --(seller cancels)--> cancelled
open --(all energy sold)--> filled            (set by trade execution, Task 08)
open --(expiresAt passes)--> expired          (derived at read time, no job)
```

* **Create**: acting participant must be a `prosumer` (else 403) and
  `quantityKwh` must not exceed `available = verified surplus - committed`
  (else 409 `INSUFFICIENT_SURPLUS`, with the available figure in the message).
  *Verified surplus* = SUM(generated - consumed) over that participant's
  VERIFIED readings. *Committed* = full quantity of open and filled listings,
  plus only the sold part of cancelled/expired ones. Readings and listings are
  aggregated separately, never joined before summing.
* **Edit / cancel**: seller only (else 403); listing must be effectively
  `open` (else 409 `LISTING_NOT_OPEN`). An edit may not lower the quantity to
  or below what is already sold (400; cancel instead) and may raise it only
  within the seller's available surplus (409). Cancelling twice is a 409.
  Cancelled and expired listings release their unsold energy.
* **Atomicity**: create, edit and cancel run inside `runExclusive`, so two
  simultaneous requests cannot oversell a seller's surplus or edit after a
  cancel. A MySQL repository must do the same with a transaction and row
  locks (`SELECT ... FOR UPDATE`).
* Order of checks: 400 (body) -> 401 (identity) -> 404 -> 403 -> 409.

## Assumptions to confirm

Currency name ("credits"); price and quantity limits; 7-day default and
30-day maximum expiry; the surplus-based listing cap and the "verified readings
only" rule; prosumers-only sellers; PATCH for edits. The README has no
listing table definition yet, so `status` values follow the README's
"open / listing status" wording and must be matched in the database phase.

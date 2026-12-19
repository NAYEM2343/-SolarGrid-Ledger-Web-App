# SolarGrid Ledger — API Contract (v1)

Repository: https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App
Companion documents: [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_MODEL.md](DATA_MODEL.md), [DECISIONS.md](DECISIONS.md).

This contract is **independent of the data source**. The mock repositories and the MySQL repositories must produce identical requests, responses, status codes and error codes. A change to this file is a contract change and must be recorded in DECISIONS.md.

---

## 1. Conventions

### 1.1 General

| Topic | Rule |
|---|---|
| Base path | `/api` for resources; `/health` for the health check. No version segment in v1. |
| Format | JSON request and response bodies (`Content-Type: application/json; charset=utf-8`). Maximum request body 16 KB. |
| Resource names | Plural, lowercase, kebab-case nouns (`/api/listings`). Actions that are not CRUD are sub-resources (`/cancel`, `/verification`, `/preview`, `/execute`). |
| Field names | `camelCase` in JSON; `snake_case` only inside the database. |
| IDs | Positive integers (JSON numbers). |
| Timestamps | ISO 8601 UTC with milliseconds and `Z`: `"2026-12-19T10:15:30.123Z"`. `intervalStart` has no fractional part. |
| **Decimals** | **Energy and money are JSON strings, never numbers.** kWh: exactly 3 decimals (`"12.500"`). Credits (SC) and prices: exactly 2 decimals (`"3.75"`). Percentages: 2 decimals. Requests that send a decimal field as a JSON number are rejected with 422. Responses always use the fixed scale. |
| Unknown fields | Rejected with 422 `VALIDATION_ERROR` (prevents clients from smuggling `sellerId`, `totalAmount`, etc.). |
| Query parameters | `camelCase`. Unknown query parameters are ignored. |
| Enumerations | `UPPER_SNAKE_CASE` strings. |

### 1.2 Request headers

| Header | Used on | Meaning |
|---|---|---|
| `X-Participant-Id` | Every endpoint except those marked **public** | Acting participant (demo identity; **not** authentication). Missing or unknown → 401 `ACTOR_REQUIRED`. Inactive participant → 403 `FORBIDDEN`. |
| `Idempotency-Key` | `POST /api/trades/execute` (required) | 8–64 characters of `[A-Za-z0-9_-]`. |
| `Content-Type` | Requests with a body | Must be `application/json`. |

### 1.3 Response headers

`X-Request-Id` on every response (echoed from the request if supplied and valid, otherwise generated).

### 1.4 Response envelope

Success:

```json
{ "success": true, "data": {}, "meta": {} }
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": [
      { "field": "quantityKwh", "code": "TOO_MANY_DECIMALS", "message": "Use at most 3 decimal places." }
    ]
  },
  "meta": { "requestId": "c0a8f1d2-7c2e-4b7a-9d1f-3a2b5c6d7e8f" }
}
```

`details` is always an array (empty when not applicable). `message` is human-readable and safe to display; it never contains stack traces, SQL or internal paths.

### 1.5 Status codes

| Code | Use |
|---|---|
| 200 | Successful read, update, delete, preview, or idempotent replay |
| 201 | Resource created (reading, listing, ledger entry) |
| 400 | Malformed request: invalid JSON, wrong content type, malformed path id (`/api/listings/abc`) — error code `MALFORMED_REQUEST` |
| 401 | Missing or unknown actor — `ACTOR_REQUIRED` |
| 403 | Authenticated actor lacks permission — `FORBIDDEN` |
| 404 | Resource not found — `NOT_FOUND` (also for unknown routes) |
| 409 | Valid request that conflicts with current state or a business rule |
| 422 | Well-formed JSON that fails field validation — `VALIDATION_ERROR` |
| 500 | Unexpected server error — `INTERNAL_ERROR` |
| 503 | Concurrency retries exhausted — `CONCURRENCY_CONFLICT` (safe to retry) |

### 1.6 Error code catalogue

| Code | HTTP | Meaning |
|---|---|---|
| `MALFORMED_REQUEST` | 400 | Bad JSON, bad content type, non-numeric id |
| `ACTOR_REQUIRED` | 401 | `X-Participant-Id` missing/unknown |
| `FORBIDDEN` | 403 | Role or ownership rule violated; inactive actor |
| `NOT_FOUND` | 404 | Entity or route does not exist |
| `VALIDATION_ERROR` | 422 | Field-level validation failure (see `details`) |
| `DUPLICATE_READING` | 409 | Reading already exists for participant and hour |
| `READING_FINALIZED` | 409 | Verify/delete not allowed for the reading's current status |
| `INSUFFICIENT_SURPLUS` | 409 | Listing quantity exceeds listable surplus |
| `LISTING_NOT_AVAILABLE` | 409 | Listing is FILLED, CANCELLED, EXPIRED (stored) or seller inactive |
| `LISTING_EXPIRED` | 409 | `expires_at` has passed |
| `INSUFFICIENT_QUANTITY` | 409 | Requested kWh exceeds remaining |
| `INSUFFICIENT_BALANCE` | 409 | Wallet cannot cover the total |
| `SELF_TRADE_NOT_ALLOWED` | 409 | Buyer is the seller |
| `ZONE_OFFLINE` | 409 | Zone grid status is OFFLINE |
| `IDEMPOTENCY_CONFLICT` | 409 | Key reused with a different body |
| `ALREADY_REVERSED` | 409 | Ledger entry already has a reversal, or is itself a reversal (stretch) |
| `CONCURRENCY_CONFLICT` | 503 | Deadlock/lock-timeout retries exhausted |
| `INTERNAL_ERROR` | 500 | Unexpected |

Validation `details[].code` values: `REQUIRED`, `INVALID_TYPE`, `INVALID_FORMAT`, `TOO_MANY_DECIMALS`, `OUT_OF_RANGE`, `UNKNOWN_FIELD`, `INVALID_ENUM`, `INVALID_RANGE` (e.g. From ≥ To), `NOT_HOUR_ALIGNED`, `INTERVAL_NOT_COMPLETE`, `EXCEEDS_CAPACITY`.

### 1.7 Pagination, sorting and filtering

List endpoints that can grow use page-based pagination:

| Query | Default | Rule |
|---|---|---|
| `page` | 1 | integer ≥ 1 |
| `pageSize` | 20 | integer 1–100 |
| `sort` | endpoint-specific | one of the tokens listed per endpoint; unknown token → 422 |

Paginated response `meta`:

```json
{ "page": 1, "pageSize": 20, "totalItems": 57, "totalPages": 3 }
```

A page beyond the last returns 200 with an empty `data` array. Date filters: `from` inclusive, `to` exclusive, ISO 8601 UTC; `from >= to` → 422 `INVALID_RANGE`. Non-paginated lists (zones, analytics) return `meta: { "count": n }`.

### 1.8 Access levels

**public** = no actor header needed. **actor** = any valid actor. **role-restricted** = listed role(s) only.

---

## 2. Endpoint index

| # | Method | Path | Access | Purpose |
|---|---|---|---|---|
| 1 | GET | `/health` | public | Health check |
| 2 | GET | `/api/zones` | public | List zones |
| 3 | GET | `/api/zones/summary` | actor | Per-zone verified energy summary |
| 4 | GET | `/api/zones/:id` | public | Zone detail |
| 5 | GET | `/api/participants` | public | List/search participants (acting-as selector) |
| 6 | GET | `/api/participants/:id/profile` | self or OPERATOR | Profile, wallet, surplus, CO₂ estimate |
| 7 | GET | `/api/readings` | actor (own) / OPERATOR (any) | List readings |
| 8 | GET | `/api/readings/summary` | actor (own) / OPERATOR (any) | Totals for the same filters |
| 9 | POST | `/api/readings` | PROSUMER/CONSUMER self; OPERATOR any | Create reading |
| 10 | PATCH | `/api/readings/:id/verification` | OPERATOR | Verify or reject |
| 11 | DELETE | `/api/readings/:id` | owner or OPERATOR | Delete PENDING/REJECTED reading |
| 12 | GET | `/api/listings` | actor | Search/filter listings |
| 13 | GET | `/api/listings/:id` | actor | Listing detail |
| 14 | POST | `/api/listings` | PROSUMER | Create listing |
| 15 | PATCH | `/api/listings/:id/cancel` | owner or OPERATOR | Cancel listing |
| 16 | POST | `/api/trades/preview` | PROSUMER, CONSUMER | Non-binding trade preview |
| 17 | POST | `/api/trades/execute` | PROSUMER, CONSUMER | Execute trade atomically |
| 18 | GET | `/api/trades/ledger` | actor (own) / OPERATOR (all) | List ledger entries |
| 19 | GET | `/api/trades/ledger/:id` | party to entry / OPERATOR | Ledger entry detail |
| 20 | POST | `/api/trades/ledger/:id/reversals` | OPERATOR | **Stretch:** reverse a trade |
| 21 | GET | `/api/analytics/surplus-leaders` | OPERATOR | Top surplus prosumers per zone |
| 22 | GET | `/api/analytics/unlisted-surplus` | OPERATOR | Surplus with no active listing |
| 23 | GET | `/api/analytics/zone-revenue` | OPERATOR | Per-zone settlement analytics |
| 24 | POST | `/api/admin/listings/expire-due` | OPERATOR | Materialise expired listings |

README's 16 planned endpoints are #1–#4 (zones), #5–#6, #7/#9, #12/#14/#15, #17/#18, #21–#23. Additions are #8, #10, #11, #13, #16, #19, #20, #24.

---

## 3. Resource representations

### 3.1 Zone

```json
{ "id": 1, "code": "Z-NORTH", "name": "North Ridge", "locationText": "Demo hillside neighbourhood",
  "capacityKw": "250.00", "gridStatus": "ONLINE", "createdAt": "2026-12-01T00:00:00.000Z" }
```

### 3.2 Participant (public form) and Profile

Public form (list): `{ "id": 7, "fullName": "Demo Prosumer One", "role": "PROSUMER", "zoneId": 1, "zoneName": "North Ridge", "isActive": true }`

Profile (self or OPERATOR):

```json
{
  "id": 7, "fullName": "Demo Prosumer One", "email": "demo.prosumer1@example.test",
  "role": "PROSUMER", "zoneId": 1, "zoneName": "North Ridge", "isActive": true,
  "installedCapacityKw": "5.50",
  "walletBalance": "120.00",
  "energy": { "generatedKwh": "412.300", "consumedKwh": "250.100", "netSurplusKwh": "162.200", "basis": "VERIFIED" },
  "listableSurplusKwh": "120.000",
  "co2OffsetKg": "185.54",
  "co2Note": "Estimate: 0.45 kg per verified generated kWh",
  "pendingReadings": 3
}
```

### 3.3 Reading

```json
{ "id": 901, "participantId": 7, "participantName": "Demo Prosumer One", "zoneId": 1,
  "intervalStart": "2026-12-18T10:00:00.000Z",
  "generatedKwh": "3.200", "consumedKwh": "0.800", "netKwh": "2.400", "batterySocPct": "76.50",
  "verificationStatus": "PENDING", "verifiedBy": null, "verifiedAt": null,
  "createdAt": "2026-12-19T08:01:12.345Z" }
```

`netKwh` is derived and may be negative (`"-1.200"`).

### 3.4 Listing

```json
{ "id": 41, "sellerId": 7, "sellerName": "Demo Prosumer One", "zoneId": 1, "zoneName": "North Ridge",
  "quantityKwh": "20.000", "remainingKwh": "14.500", "soldKwh": "5.500", "pricePerKwh": "2.50",
  "status": "PARTIALLY_FILLED",
  "expiresAt": "2026-12-21T18:00:00.000Z", "createdAt": "2026-12-19T09:00:00.000Z", "cancelledAt": null }
```

`status` is the **effective** status (an overdue OPEN/PARTIALLY_FILLED listing is reported as `EXPIRED`).

### 3.5 Ledger entry

```json
{ "id": 123, "reference": "SGL-000123", "entryType": "TRADE", "status": "COMPLETED",
  "listingId": 41, "buyerId": 12, "buyerName": "Demo Consumer Two",
  "sellerId": 7, "sellerName": "Demo Prosumer One", "zoneId": 1, "zoneName": "North Ridge",
  "quantityKwh": "5.500", "unitPrice": "2.50", "totalAmount": "13.75",
  "reversesLedgerId": null, "reason": null, "createdAt": "2026-12-19T10:15:30.123Z" }
```

`status` ∈ `COMPLETED`, `REVERSED` (a trade that has a reversal), `REVERSAL` (a reversal entry). The idempotency key is never returned.

---

## 4. Endpoints

### 4.1 System

**GET `/health`** (public) → 200 `{ "success": true, "data": { "status": "ok", "dataSource": "mock", "time": "…" } }`. It must not reveal credentials or connection strings.

### 4.2 Zones

**GET `/api/zones`** (public) → 200, `data`: `Zone[]`, `meta: { count }`. Optional `gridStatus`. Sorted by `name`.

**GET `/api/zones/:id`** (public) → 200 `Zone` | 404.

**GET `/api/zones/summary`** (actor) — query: `from`, `to`, `zoneId`. Basis: VERIFIED readings only. Sorted by zone name.

```json
{ "success": true,
  "data": [ { "zoneId": 1, "code": "Z-NORTH", "name": "North Ridge", "gridStatus": "ONLINE",
              "capacityKw": "250.00", "participantCount": 9,
              "generatedKwh": "5120.400", "consumedKwh": "3987.250", "netSurplusKwh": "1133.150",
              "co2OffsetKg": "2304.18", "pendingReadings": 6 } ],
  "meta": { "count": 3, "basis": "VERIFIED" } }
```

### 4.3 Participants

**GET `/api/participants`** (public) — query: `q` (name prefix/substring), `zoneId`, `role`, `isActive` (default `true`), `page`, `pageSize`; sort `name_asc` (default). Public form only (no email or balance).

**GET `/api/participants/:id/profile`** — self or OPERATOR, else 403. 404 if missing.

### 4.4 Readings

**GET `/api/readings`** — query: `participantId`, `zoneId`, `from`, `to` (on `intervalStart`), `verification` (`PENDING|VERIFIED|REJECTED`), `page`, `pageSize`, `sort` (`newest` default, `oldest`). A non-OPERATOR actor is **always restricted to own readings** (a different `participantId` → 403).

**GET `/api/readings/summary`** — same filters, no pagination.

```json
{ "success": true,
  "data": { "readingCount": 120, "pendingCount": 8, "generatedKwh": "412.300", "consumedKwh": "250.100",
            "netSurplusKwh": "162.200", "co2OffsetKg": "185.54" },
  "meta": { "basis": "VERIFIED", "co2Note": "Estimate: 0.45 kg per verified generated kWh" } }
```

`readingCount` counts rows matching the filters (any status); the energy totals and CO₂ count VERIFIED only.

**POST `/api/readings`** → 201 `Reading` (status PENDING).

```json
{ "participantId": 7, "intervalStart": "2026-12-18T10:00:00.000Z",
  "generatedKwh": "3.200", "consumedKwh": "0.800", "batterySocPct": "76.50" }
```

Rules: see DATA_MODEL.md §6.1. Non-OPERATOR actors may only set `participantId` to themselves (else 403). Errors: 422 (`NOT_HOUR_ALIGNED`, `INTERVAL_NOT_COMPLETE`, `EXCEEDS_CAPACITY`, `TOO_MANY_DECIMALS`, `OUT_OF_RANGE`, …), 409 `DUPLICATE_READING`, 404 unknown participant.

**PATCH `/api/readings/:id/verification`** (OPERATOR) — body `{ "status": "VERIFIED" }` or `"REJECTED"`. → 200 `Reading`. 409 `READING_FINALIZED` if not PENDING.

**DELETE `/api/readings/:id`** (owner or OPERATOR) → 200 `{ "data": { "id": 901, "deleted": true } }`. 409 `READING_FINALIZED` if VERIFIED.

### 4.5 Listings

**GET `/api/listings`** (actor) — query:

| Query | Meaning |
|---|---|
| `q` | Seller name contains (case-insensitive) |
| `sellerId`, `zoneId` | Exact filters |
| `minPrice`, `maxPrice` | SC per kWh, 2-decimal strings |
| `status` | `AVAILABLE` (default = OPEN + PARTIALLY_FILLED, effective), `OPEN`, `PARTIALLY_FILLED`, `FILLED`, `CANCELLED`, `EXPIRED`, `ALL` |
| `sort` | `newest` (default), `oldest`, `price_asc`, `price_desc` |
| `page`, `pageSize` | Pagination |

Filtering and sorting use the **effective** status. Ties in sort are broken by `id` descending for stable paging.

**GET `/api/listings/:id`** → 200 `Listing` | 404.

**POST `/api/listings`** (PROSUMER) → 201 `Listing` (status OPEN, remaining = quantity). The seller is always the actor.

```json
{ "quantityKwh": "20.000", "pricePerKwh": "2.50", "expiresAt": "2026-12-21T18:00:00.000Z" }
```

Errors: 403 (non-prosumer), 422 (range/format; expiry outside now+5 min … now+30 days), 409 `INSUFFICIENT_SURPLUS` (`details` contains `listableSurplusKwh`), 409 `ZONE_OFFLINE`.

**PATCH `/api/listings/:id/cancel`** (owner or OPERATOR) — no body. → 200 `Listing` (status `CANCELLED`). 403 non-owner; 409 `LISTING_NOT_AVAILABLE` if already FILLED/CANCELLED/effectively EXPIRED.

### 4.6 Trades

**POST `/api/trades/preview`** (PROSUMER, CONSUMER) — read-only; never writes.

```json
{ "listingId": 41, "quantityKwh": "5.500" }
```

→ 200 (always, even when blocked, as long as the request is well-formed and the listing exists):

```json
{ "success": true,
  "data": {
    "listingId": 41, "sellerId": 7, "sellerName": "Demo Prosumer One", "zoneId": 1, "zoneName": "North Ridge",
    "quantityKwh": "5.500", "pricePerKwh": "2.50", "totalAmount": "13.75",
    "buyerBalance": "40.00", "buyerBalanceAfter": "26.25",
    "listingRemainingKwh": "14.500", "listingRemainingAfterKwh": "9.000",
    "canExecute": true, "blockers": [],
    "previewedAt": "2026-12-19T10:14:00.000Z"
  },
  "meta": { "binding": false } }
```

When blocked: `"canExecute": false` and `"blockers": [ { "code": "INSUFFICIENT_BALANCE", "message": "Your balance is lower than the total." } ]`. Blocker codes are those in DATA_MODEL.md §6.4 rules 4–9. Missing listing → 404; invalid fields → 422; non-trading role → 403.

**POST `/api/trades/execute`** (PROSUMER, CONSUMER) — headers: `Idempotency-Key` (required), `X-Participant-Id`. Same body as preview. Buyer = actor.

→ **201** first execution:

```json
{ "success": true,
  "data": {
    "entry": { "id": 123, "reference": "SGL-000123", "entryType": "TRADE", "status": "COMPLETED",
               "listingId": 41, "buyerId": 12, "buyerName": "Demo Consumer Two", "sellerId": 7,
               "sellerName": "Demo Prosumer One", "zoneId": 1, "zoneName": "North Ridge",
               "quantityKwh": "5.500", "unitPrice": "2.50", "totalAmount": "13.75",
               "reversesLedgerId": null, "reason": null, "createdAt": "2026-12-19T10:15:30.123Z" },
    "listing": { "id": 41, "remainingKwh": "9.000", "status": "PARTIALLY_FILLED" },
    "buyerBalance": "26.25"
  },
  "meta": { "idempotentReplay": false } }
```

→ **200** replay (same key, same `listingId` and `quantityKwh` by the same buyer): same `data` as the original (listing fields reflect current state) with `"idempotentReplay": true`; nothing is written.

Errors: 422 (body or missing/invalid `Idempotency-Key`, `details.field = "Idempotency-Key"`), 403, 404, 409 with one of `LISTING_NOT_AVAILABLE`, `LISTING_EXPIRED`, `SELF_TRADE_NOT_ALLOWED`, `ZONE_OFFLINE`, `INSUFFICIENT_QUANTITY`, `INSUFFICIENT_BALANCE`, `IDEMPOTENCY_CONFLICT`; 503 `CONCURRENCY_CONFLICT`. **On every error nothing is written.** The client must not send `buyerId`, `sellerId`, `pricePerKwh`, `totalAmount`, `balance` or `status`; they are rejected as `UNKNOWN_FIELD`.

**GET `/api/trades/ledger`** — query: `role` (`buyer|seller|any`, default `any`; applies to the actor, or to `participantId` for OPERATOR), `participantId` (OPERATOR only), `zoneId`, `from`, `to`, `status` (`COMPLETED|REVERSED|REVERSAL|ALL`, default `ALL`), `page`, `pageSize`, `sort` (`newest` default, `oldest`). Non-OPERATOR actors only ever receive entries where they are buyer or seller. Returns `LedgerEntry[]` with pagination `meta`.

**GET `/api/trades/ledger/:id`** → 200 `LedgerEntry` plus `"reversal": LedgerEntry | null` for a TRADE. 403 if the actor is neither buyer nor seller nor OPERATOR; 404 if missing.

**POST `/api/trades/ledger/:id/reversals`** (OPERATOR, **stretch**) — body `{ "reason": "Meter fault confirmed" }` (5–255 chars). Appends a REVERSAL entry, credits the buyer and debits the seller atomically (same transaction rules as execute). → 201 reversal `LedgerEntry`. Errors: 404; 409 `ALREADY_REVERSED`; 409 `INSUFFICIENT_BALANCE` (seller cannot cover); 422.

### 4.7 Analytics (OPERATOR)

All accept `zoneId`, `from`, `to`. Basis is VERIFIED readings and completed, non-reversed trades.

**GET `/api/analytics/surplus-leaders`** — query `limit` (1–10, default 3, per zone). Window-ranked within zone.

```json
{ "data": [ { "zoneId": 1, "zoneName": "North Ridge", "rank": 1, "participantId": 7,
              "fullName": "Demo Prosumer One", "netSurplusKwh": "162.200" } ],
  "meta": { "count": 9, "limitPerZone": 3 } }
```

**GET `/api/analytics/unlisted-surplus`** — prosumers with positive verified net surplus and **no** active listing.

```json
{ "data": [ { "participantId": 9, "fullName": "Demo Prosumer Three", "zoneName": "East Fields",
              "netSurplusKwh": "48.600", "listableSurplusKwh": "48.600" } ], "meta": { "count": 4 } }
```

**GET `/api/analytics/zone-revenue`** — per zone.

```json
{ "data": [ { "zoneId": 1, "zoneName": "North Ridge", "completedTradeCount": 14,
              "energyTradedKwh": "96.250", "settlementVolume": "241.80", "averageUnitPrice": "2.51" } ],
  "meta": { "count": 3 } }
```

`averageUnitPrice` = settlementVolume ÷ energyTradedKwh, rounded to 2 decimals, `"0.00"` when no trades. Reversed trades and reversal rows are excluded.

### 4.8 Admin maintenance

**POST `/api/admin/listings/expire-due`** (OPERATOR) — no body. Sets stored status EXPIRED on OPEN/PARTIALLY_FILLED listings whose `expires_at ≤ now`. Idempotent. → 200 `{ "data": { "expiredCount": 2 } }`.

---

## 5. Contract rules for implementers

1. A service never trusts client-provided seller, price, total, balances, status or remaining quantity.
2. Totals are computed once, on the server, with the rounding rule in PRODUCT_BRIEF.md §3.1, using integer (BigInt or bounded-integer) arithmetic — never floating point.
3. Authorisation is evaluated before business validation, and business validation before any write.
4. Mock and MySQL adapters must return identical envelopes, codes and ordering. A shared contract test suite (ARCHITECTURE.md §12) runs against both.
5. Adding a field to a response is non-breaking; removing or renaming one, or changing a code, is breaking and requires a DECISIONS.md entry.

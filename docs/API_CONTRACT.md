# SolarGrid Ledger — API Contract

Base URL: `VITE_API_BASE_URL` (default `http://localhost:5000`, origin only).

## Authentication & Common Headers
- `Content-Type: application/json` for POST/PATCH requests with JSON bodies.
- **`Authorization: Bearer <token>`** — HMAC-SHA256 signed expiring session token returned by `POST /api/auth/login` (default 8h TTL, signed with `SESSION_SECRET`). Middleware verifies signature (`timingSafeEqual`), expiration, reloads the participant, and rejects suspended accounts with `403 ACCOUNT_INACTIVE`.
- `X-Demo-Participant-Id: <id>` — accepted **only** when `NODE_ENV=test` (strictly disabled in development/production so callers cannot spoof identity or impersonate operators).
- `Idempotency-Key: <8-128 chars [A-Za-z0-9_-]>` required on `POST /api/trades` and `POST /api/trades/execute`.
- **Currency & Timezone:** All monetary values use Bangladesh taka (`BDT`, `৳`, integer paisa arithmetic — fictional demo money). All timestamps are stored/returned in UTC ISO-8601 and displayed/grouped in `Asia/Dhaka` (`UTC+06:00`).

## Unified Response Envelope
Every endpoint returns:
```json
{ "success": true, "data": {}, "meta": {} }
```
Errors return:
```json
{ "success": false, "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": [] } }
```
Trade execution sets `Idempotency-Replayed: true|false` (exposed via CORS).

## Endpoints

| Method | Path | Identity / Role | Purpose & Key Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Process liveness (`status: "ok"`, `dataSource`, `isDemoData`). |
| `GET` | `/health/ready` | Public | Readiness check (`200` mock or MySQL connected; `503` if MySQL unreachable). |
| `GET` | `/api/auth/accounts` | **Only when `DEMO_MODE=true`** | Returns `403` when `DEMO_MODE=false` (default). When enabled, returns classroom demo accounts `{ users, admins }`. |
| `POST` | `/api/auth/login` | Public (rate-limited) | Sign in by (`{ email }` OR `{ participantId }`) + `{ accessCode }`. Returns `{ token, expiresAt, participant, portal }` (never returns `accessCode`). Rate-limited (`10` failures / `15 min` → `429 TOO_MANY_ATTEMPTS`). Generic `401 INVALID_CREDENTIALS` (`"Invalid credentials or access code."`) for wrong account or wrong code; `403 ACCOUNT_INACTIVE` if suspended. |
| `GET` | `/api/auth/me` | Required (Bearer) | Validates current session token and returns active `{ participant, portal }`. |
| `GET` | `/api/admin/overview` | Required (`operator`) | Platform KPI snapshot across zones, participants, listings, trades, meters, maintenance, disputes, and certificates. |
| `GET` | `/api/zones` | Public | List microgrid zones (`Mirpur`, `Dhanmondi`, `Agrabad` — sample BD locations). |
| `GET` | `/api/zones/interconnections` | Public | Explicit microgrid corridor descriptors (all 3 pairs `enabled: false` by default). |
| `GET` | `/api/zones/summary` | Public | Subquery-first per-zone energy summary (`zoneId`, `from`, `to`, `status`). |
| `GET` | `/api/zones/:id/energy-balance` | Public | Conserved local interval energy balance (`Generation + GridImport + BatteryDischarge === ServedConsumption + BatteryCharge + GridExport + Losses + CurtailedEnergy`), battery stored kWh/SoC, unmet demand, and transfer limits (`kW`). |
| `PATCH` | `/api/zones/:id/status` | Required (`operator`) | Update zone `gridStatus` (`online` \| `degraded` \| `offline`). **MySQL handoff:** requires `UPDATE` grant on `microgrid_zones`. |
| `GET` | `/api/participants` | **Required** | List participants (`role`, `zoneId`, `q`, `page`, `limit`). Omits email. Strips `walletBalance`/`openingBalance` on rows belonging to other participants when caller is not `operator`. |
| `POST` | `/api/participants` | Required (`operator`) | Create active resident (`prosumer` \| `consumer`). Server sets `openingBalance = 0`, `walletBalance = 0`, `isActive = true` and returns generated `accessCode` once to the operator. |
| `GET` | `/api/participants/:id/listing-capacity` | **Required** (self or `operator`) | Rolling 7-day Dhaka surplus minus **all** unexpired open listings + sold energy inside window. Returns `verifiedSurplusKwh`, `simulatedAvailableSurplusKwh`, `reservedOpenKwh`, `committedKwh`, `availableKwh`, `windowDays`, `windowStartAt`, `isSimulated: true`. |
| `PATCH` | `/api/participants/:id/status` | Required (`operator`) | Activate/suspend non-operator participant (`isActive`). Cannot suspend self or operators. |
| `GET` | `/api/readings` | **Required** (self or `operator`) | Paginated meter readings (`zoneId`, `participantId`, `from`, `to`, `status`, `page`, `limit`). Non-operators are scoped to self (`403` on mismatched `participantId`). |
| `POST` | `/api/readings` | Required | Create unverified reading (residents scoped to self). Validates battery SoC `0–100`. |
| `PATCH` | `/api/readings/:id/verify` | Required (`operator`) | Verify an unverified reading (`403 OPERATOR_ONLY`, `409 ALREADY_VERIFIED`). |
| `DELETE` | `/api/readings/:id` | Required (owner or `operator`) | Delete an **unverified** reading (`409 CANNOT_DELETE_VERIFIED_READING`). |
| `GET` | `/api/simulator/status` | Required | Read-only status of the automatic background smart-meter feed (interval-exact ticks, `floor3` cap at `ratedCapacityKw * dt`, battery `stepBatterySoc`). |
| `GET` | `/api/meters` | Required | List smart meters (scoped to self/zone for residents; all for operator). |
| `GET` | `/api/meters/models` | Required | Distinct inverter model list. |
| `PATCH` | `/api/meters/:id/status` | Required (`operator`) | Set meter status (`active` \| `maintenance` \| `faulty`); auto-appends maintenance log. |
| `GET` | `/api/tariffs` | Required | List zone tariff plans (`zoneId`, `activeOnly`). Default bounds `4.63–17.35 BDT/kWh`, CO₂ `0.620 kg/kWh`. |
| `PATCH` | `/api/tariffs/:id` | Required (`operator`) | Update tariff plan; blocks deactivating a zone's last active tariff (`409 LAST_ACTIVE_TARIFF`). |
| `GET` | `/api/wallets/transactions` | Required | Append-only wallet statement (`OPENING_CREDIT`, `TRADE_DEBIT`, `TRADE_CREDIT`, `REVERSAL_REFUND`, `REVERSAL_CLAWBACK`). Residents scoped to self. |
| `GET` | `/api/wallets/activity` | Required | Paginated unified chronological feed combining ALL `energy_ledger` + `wallet_transactions` rows (no 200/1000 cap). Signed BDT amounts, `currency: "BDT"`. |
| `GET` | `/api/maintenance` | Required | List grid maintenance logs (`zoneId`, `meterId`, `eventType`, `openOnly`). |
| `POST` | `/api/maintenance` | Required (`operator`) | Create maintenance log (`OUTAGE` \| `DEGRADATION` \| `INSPECTION` \| `METER_FAULT` \| `RESTORED`). |
| `PATCH` | `/api/maintenance/:id/resolve` | Required (`operator`) | Mark log resolved (`409 ALREADY_RESOLVED`). |
| `GET` | `/api/disputes` | Required | List trade disputes (residents see own/counterparty; operator sees all). |
| `POST` | `/api/disputes` | Required (buyer/seller) | Open dispute on unreversed `P2P_TRADE` (`409 DISPUTE_ALREADY_OPEN`, `409 TRADE_ALREADY_REVERSED`). |
| `DELETE` | `/api/disputes/:id` | Required (raiser) | Withdraw `open` dispute (`409 DISPUTE_NOT_OPEN`). |
| `PATCH` | `/api/disputes/:id/resolve` | Required (`operator`) | `{ action: "dismiss" \| "reverse", resolutionNote }`; re-checks dispute status before updating; `"reverse"` runs atomic reversal + wallet refund/clawback. |
| `GET` | `/api/certificates` | Required | List carbon certificates (self-scoped for residents); includes `eligibilityBasis` & `isSimulatedAssumption: true`. |
| `GET` | `/api/certificates/summary` | Required | Zone-level grouped CO₂ totals with `?minOffsetKg=`. |
| `POST` | `/api/certificates/issue` | Required (`operator`) | Strict integer `participantId`, Dhaka-time `periodEnd <= today`, overlap guard (`409 CERTIFICATE_ALREADY_ISSUED`), zero-gen guard (`409 NO_VERIFIED_GENERATION`), discloses `eligibleDisplacedGridKwh` (net of assumed distribution loss). |
| `GET` | `/api/listings` | Optional | Filter/sort/paginate listings (`zoneId`, `sellerId`, `status`, price/kWh ranges, `q`, `sort`, `page`, `limit`). |
| `GET` | `/api/listings/:id` | Optional | Single listing detail with `actions`. |
| `POST` | `/api/listings` | Required (`prosumer`) | Create open listing enforcing verified surplus minus all unexpired open listings + zone tariff range (`4.63–17.35 BDT/kWh`). |
| `PATCH` | `/api/listings/:id` | Required (seller) | Edit open listing (`quantityKwh > soldKwh`, tariff range, `expiresAt`). |
| `PATCH` | `/api/listings/:id/cancel` | Required (seller) | Cancel open listing and release unsold capacity. |
| `POST` | `/api/trades/quote` | Required (non-operator) | Server-derived quote in integer paisa (`unit: "BDT"`). **Enforces microgrid boundary** (`409 CROSS_ZONE_TRADE_NOT_ALLOWED`, `409 MICROGRID_OFFLINE`, `409 INTERCONNECTION_CAPACITY_EXCEEDED`). |
| `POST` | `/api/trades` | Required (non-operator) | Atomic local microgrid trade (`Idempotency-Key` required; `201` new, `200` replay, `409` cross-zone/offline/insufficient stock or balance/key conflict). |
| `POST` | `/api/trades/execute` | Required (non-operator) | Alias for `POST /api/trades`. |
| `GET` | `/api/trades` | Required | Scoped trade history (`role`, `limit`, `offset`); reflects effective `'reversed'` status. |
| `GET` | `/api/trades/:tradeId` | Required | Single trade detail scoped to buyer/seller/operator. |
| `POST` | `/api/trades/:tradeId/reverse` | Required (`operator`) | Alias for append-only reversal. |
| `GET` | `/api/ledger` | Required | Paginated append-only ledger (`P2P_TRADE` + `REVERSAL`) with `summary` for residents (`null` for operator). |
| `POST` | `/api/ledger/:entryId/reverse` | Required (`operator`) | Append-only reversal recording `energyDisposition: "delivered_not_restored"` (`409 ALREADY_REVERSED`, `ENTRY_NOT_REVERSIBLE`, `INSUFFICIENT_SELLER_BALANCE`). |
| `GET` | `/api/analytics/energy` | Optional | Verified energy totals grouped in **`Asia/Dhaka`** (`day` \| `week` \| `month`). |
| `GET` | `/api/analytics/trades` | Optional | Completed trade volume, settlement (`BDT`), and weighted average price. |
| `GET` | `/api/analytics/activity` | Optional | Listing activity and trade status breakdown. |
| `GET` | `/api/analytics/zones` | Optional | Subquery-first zone energy & trading comparison. |
| `GET` | `/api/analytics/participants` | Required | Hashed-alias summary (`P-XXXXXX`); self-only for residents, aliased for operators. |

## Deferred MySQL 8.4 Parity
See [MYSQL_HANDOFF_GUIDE.md](MYSQL_HANDOFF_GUIDE.md) for the exact SQL DDL, grants, stored procedure checks, UTC→Dhaka reporting fix, and repository parity items pending database-team integration.

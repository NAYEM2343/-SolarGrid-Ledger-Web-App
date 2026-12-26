# SolarGrid Ledger — API Contract

Base URL: `VITE_API_BASE_URL` (default `http://localhost:5000`, origin only).

## Common Headers
- `Content-Type: application/json` for POST/PATCH requests with JSON bodies.
- `X-Demo-Participant-Id: <id>` for demo actor identity (**not production authentication**). Suspended accounts (`isActive === false`) are rejected centrally with `403 ACCOUNT_INACTIVE`.
- `Idempotency-Key: <8-128 chars [A-Za-z0-9_-]>` required on `POST /api/trades` and `POST /api/trades/execute`.

## Unified Response Envelope
Every endpoint (including `/api/trades/*`, `/api/ledger/*`, and `/api/analytics/*`) returns:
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
| `GET` | `/api/auth/accounts` | Public | Demo accounts grouped into `{ users, admins }` (includes fictional email, `walletBalance`, `isActive`). |
| `POST` | `/api/auth/login` | Public | Sign in by `{ email }` OR `{ participantId }`; returns `{ participant, portal }`; `403 ACCOUNT_INACTIVE` if suspended. |
| `GET` | `/api/admin/overview` | Required (`operator`) | Platform KPI snapshot (`pendingVerifications`, `totalZones`, `onlineZones`, `totalParticipants`, `activeParticipants`, `openListings`, `completedTrades`, `reversedTrades`, `totalVerifiedSurplusKwh`). |
| `GET` | `/api/zones` | Public | List microgrid zones. |
| `GET` | `/api/zones/summary` | Public | Subquery-first per-zone energy summary (`zoneId`, `from`, `to`, `status`). |
| `PATCH` | `/api/zones/:id/status` | Required (`operator`) | Update zone `gridStatus` (`online` \| `degraded` \| `offline`). **Deferred DB note:** requires `UPDATE` grant on `microgrid_zones` in MySQL mode. |
| `GET` | `/api/participants` | Public | List participants (`role`, `zoneId`, `q`, `page`, `limit`). Omits email. |
| `GET` | `/api/participants/:id/listing-capacity` | Public | Verified surplus, committed kWh, and available listable kWh. |
| `PATCH` | `/api/participants/:id/status` | Required (`operator`) | Activate/suspend non-operator participant (`isActive: bool \| 0 \| 1`). Cannot suspend self or operators. |
| `GET` | `/api/readings` | Public | Paginated meter readings (`zoneId`, `participantId`, `from`, `to`, `status`, `page`, `limit`). |
| `POST` | `/api/readings` | **Required** | Create unverified reading. Residents scoped to self (may omit `participantId` or send own ID; mismatched ID returns `403 OWNERSHIP_REQUIRED`). Operators cannot log for self/operators (`403 OPERATOR_NO_METER`) or suspended residents (`403 ACCOUNT_INACTIVE`). Battery SoC validated to `0–100`, max 2 decimals. |
| `PATCH` | `/api/readings/:id/verify` | Required (`operator`) | Verify an unverified reading (`403 OPERATOR_ONLY`, `409 ALREADY_VERIFIED`). |
| `DELETE` | `/api/readings/:id` | Required (owner or `operator`) | Delete an **unverified** reading (`409 CANNOT_DELETE_VERIFIED_READING` if verified). |
| `GET` | `/api/simulator/status` | Required (`prosumer`, `consumer`, `operator`) | Inspect virtual smart-meter auto-telemetry state, counters, and recent tick summaries (`isSimulation: true`). |
| `POST` | `/api/simulator/start` | Required (`operator`) | Start grid-wide auto-telemetry timer (`intervalSec` `5..300`, `weather`, `solarHour` `0..23`, `autoAdvanceHour`, `maxTicks` `1..200`, optional `runImmediately`). Always starts paused on boot. |
| `POST` | `/api/simulator/stop` | Required (`operator`) | Stop grid-wide auto-telemetry timer cleanly (`stoppedReason: "operator_stopped"`). |
| `POST` | `/api/simulator/tick` | Required (`operator`) | Execute 1 immediate grid-wide batch of simulated **unverified** readings across active non-operator residents (`weather`, `solarHour`). |
| `POST` | `/api/simulator/generate-self` | Required (`prosumer`, `consumer`) | Generate and persist 1 simulated **unverified** reading strictly for the signed-in resident (`weather`, `solarHour`). Rejects operators (`403 OPERATOR_NO_METER`) and suspended accounts (`403 ACCOUNT_INACTIVE`). |
| `GET` | `/api/listings` | Optional | Filter/sort/paginate listings (`zoneId`, `sellerId`, `status`, `minKwh`, `maxKwh`, `minPrice`, `maxPrice`, `q`, `sort`, `page`, `limit`). Returns server-derived `actions.{canEdit, canCancel}` and derived effective `status`. |
| `GET` | `/api/listings/:id` | Optional | Single listing detail with `actions`. |
| `POST` | `/api/listings` | Required (`prosumer`) | Create open listing (`quantityKwh`, `pricePerKwh`, optional `expiresAt <= 30d`). Enforces verified surplus capacity. |
| `PATCH` | `/api/listings/:id` | Required (seller) | Edit open listing (`quantityKwh > soldKwh`, `pricePerKwh`, `expiresAt`). |
| `PATCH` | `/api/listings/:id/cancel` | Required (seller) | Cancel open listing and release unsold capacity. |
| `POST` | `/api/trades/quote` | Required (non-operator) | Server-derived trade quote (`listingId` string, `quantityKwh`). Mock mode includes `buyerBalance`, `projectedBalance`, and `remainingAfterKwh`; MySQL parity deferred to groupmate. |
| `POST` | `/api/trades` | Required (non-operator) | Execute trade atomically (`Idempotency-Key` required; `201` new, `200` idempotent replay, `409` on key payload mismatch / insufficient stock / insufficient balance). |
| `POST` | `/api/trades/execute` | Required (non-operator) | Alias for `POST /api/trades`. |
| `GET` | `/api/trades` | Required | Scoped trade history (`role=all\|buyer\|seller`, `limit` 1–200, `offset >= 0`; invalid values return `400`). |
| `GET` | `/api/trades/:tradeId` | Required | Single trade detail scoped to buyer/seller/operator. |
| `POST` | `/api/trades/:tradeId/reverse` | Required (`operator`) | Alias for append-only reversal. |
| `GET` | `/api/ledger` | Required | Paginated append-only ledger (`P2P_TRADE` + `REVERSAL`) with `summary` for residents (`null` for operator). Invalid `limit`/`offset` return `400`. |
| `POST` | `/api/ledger/:entryId/reverse` | Required (`operator`) | Append-only reversal (`reason` 1–255 chars; `409 ALREADY_REVERSED`, `ENTRY_NOT_REVERSIBLE`, `INSUFFICIENT_SELLER_BALANCE`). |
| `GET` | `/api/analytics/energy` | Optional | Period verified energy totals (`from`, `to`, `groupBy=day\|week\|month`, `zoneId`). |
| `GET` | `/api/analytics/trades` | Optional | Period completed trade volume, settlement (`SC`), and weighted average price. |
| `GET` | `/api/analytics/activity` | Optional | Listing activity and trade status summary (`completed`, `reversed`, `reversal`, `disputed`). |
| `GET` | `/api/analytics/zones` | Optional | Subquery-first zone energy & trading comparison (no double counting). |
| `GET` | `/api/analytics/participants` | Optional | Privacy-preserving hashed-alias summary (`P-XXXXXX`); self-only for participants, all-aliased for operators. |

## Deferred Database Parity Items (Groupmate)
- `mysqlTradeRepository.js`: exclude reversed trades from `listLedger()` summary totals and add `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` to `quote()`.
- `database/programmable/02_functions_and_procedures.sql`: validate `is_active = 1` inside `sp_execute_trade`.
- `database/docker-init/00_init.sh` & `05_coursework_privileges.sql`: grant `UPDATE` on `microgrid_zones` to `solargrid_app`.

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
| `GET` | `/api/auth/accounts` | Public | Demo accounts grouped into `{ users, admins }` (includes fictional email, `walletBalance`, `isActive`, and deterministic `accessCode` `SG-XXXXXX`). |
| `POST` | `/api/auth/login` | Public | Sign in by (`{ email }` OR `{ participantId }`) + required `{ accessCode }` (case-insensitive `SG-XXXXXX` derived without DB schema changes); returns `{ participant, portal }`; `400` if code/identifier missing, `401 INVALID_ACCESS_CODE` if mismatched, `403 ACCOUNT_INACTIVE` if suspended. |
| `GET` | `/api/admin/overview` | Required (`operator`) | Platform KPI snapshot (`pendingVerifications`, `totalZones`, `onlineZones`, `totalParticipants`, `activeParticipants`, `openListings`, `completedTrades`, `reversedTrades`, `totalVerifiedSurplusKwh`, plus `activeSmartMeters`, `openMaintenanceLogs`, `openDisputes`, `issuedCertificates`). |
| `GET` | `/api/zones` | Public | List microgrid zones. |
| `GET` | `/api/zones/summary` | Public | Subquery-first per-zone energy summary (`zoneId`, `from`, `to`, `status`). |
| `PATCH` | `/api/zones/:id/status` | Required (`operator`) | Update zone `gridStatus` (`online` \| `degraded` \| `offline`). **Deferred DB note:** requires `UPDATE` grant on `microgrid_zones` in MySQL mode. |
| `GET` | `/api/participants` | Public | List participants (`role`, `zoneId`, `q`, `page`, `limit`). Omits email. |
| `POST` | `/api/participants` | Required (`operator`) | Create active resident (`{ name, email, role: "prosumer" \| "consumer", zoneId }`). Rejects `operator`, client-supplied balances (`walletBalance`/`openingBalance`), `isActive`, or unknown fields (`400`); duplicate email case-insensitively (`409 EMAIL_ALREADY_EXISTS`); unknown zone (`404`). Server assigns `openingBalance = 0.00`, `walletBalance = 0.00`, `isActive = true` via schema defaults and returns deterministic `accessCode` (`SG-XXXXXX`). **Deferred DB note:** requires `INSERT` grant on `participants` in MySQL mode. |
| `GET` | `/api/participants/:id/listing-capacity` | Public | Verified surplus, committed kWh, and available listable kWh. |
| `PATCH` | `/api/participants/:id/status` | Required (`operator`) | Activate/suspend non-operator participant (`isActive: bool \| 0 \| 1`). Cannot suspend self or operators. |
| `GET` | `/api/readings` | Public | Paginated meter readings (`zoneId`, `participantId`, `from`, `to`, `status`, `page`, `limit`). |
| `POST` | `/api/readings` | **Required** | Create unverified reading. Residents scoped to self (may omit `participantId` or send own ID; mismatched ID returns `403 OWNERSHIP_REQUIRED`). Operators cannot log for self/operators (`403 OPERATOR_NO_METER`) or suspended residents (`403 ACCOUNT_INACTIVE`). Battery SoC validated to `0–100`, max 2 decimals. |
| `PATCH` | `/api/readings/:id/verify` | Required (`operator`) | Verify an unverified reading (`403 OPERATOR_ONLY`, `409 ALREADY_VERIFIED`). |
| `DELETE` | `/api/readings/:id` | Required (owner or `operator`) | Delete an **unverified** reading (`409 CANNOT_DELETE_VERIFIED_READING` if verified). |
| `GET` | `/api/simulator/status` | Required (`prosumer`, `consumer`, `operator`) | Read-only status of the automatic background smart-meter feed (`running`, `lastTickAt`, `totalReadingsGenerated`, `ticksCompleted`, `currentSolarHour`, `weather`). Auto-starts on `server.js` boot (disabled when `NODE_ENV=test` or `AUTO_TELEMETRY_ENABLED=false`). Manual start/stop/tick/generate-self HTTP endpoints removed. |
| `GET` | `/api/meters` | Required | List smart meters (residents scoped to self or own zone; operator sees all). Filters: `zoneId`, `participantId`, `status`, `inverterModel`. |
| `GET` | `/api/meters/models` | Required | Distinct inverter model list (`SELECT DISTINCT` equivalent). |
| `PATCH` | `/api/meters/:id/status` | Required (`operator`) | Set meter status (`active` \| `maintenance` \| `faulty`); auto-appends a `grid_maintenance_logs` record. |
| `GET` | `/api/tariffs` | Required | List zone tariff plans (`zoneId`, `activeOnly`). |
| `PATCH` | `/api/tariffs/:id` | Required (`operator`) | Update tariff plan (`0.01 <= minPricePerKwh < maxPricePerKwh <= 1000`, `utilityFeedInRate >= 0`, `0.001 <= co2FactorKgPerKwh <= 5.000`). Enforced on `POST`/`PATCH /api/listings` (`400 TARIFF_PRICE_OUT_OF_RANGE`). |
| `GET` | `/api/wallets/transactions` | Required | Append-only wallet statement (`OPENING_CREDIT`, `TRADE_DEBIT`, `TRADE_CREDIT`, `REVERSAL_REFUND`, `REVERSAL_CLAWBACK`). Residents scoped to self; operator sees all. |
| `GET` | `/api/wallets/activity` | Required | Unified chronological feed combining `energy_ledger` + `wallet_transactions` (`UNION` equivalent). |
| `GET` | `/api/maintenance` | Required | List grid maintenance logs (`zoneId`, `meterId`, `eventType`, `openOnly`). |
| `POST` | `/api/maintenance` | Required (`operator`) | Create a maintenance event (`OUTAGE` \| `DEGRADATION` \| `INSPECTION` \| `METER_FAULT` \| `RESTORED`). Also auto-logged on zone/meter status changes. |
| `PATCH` | `/api/maintenance/:id/resolve` | Required (`operator`) | Mark log resolved (`409 ALREADY_RESOLVED` if already closed). |
| `GET` | `/api/disputes` | Required | List trade disputes (residents see own/counterparty cases; operator sees all). Filters: `status`, `zoneId`. |
| `POST` | `/api/disputes` | Required (buyer/seller) | Open dispute on unreversed `P2P_TRADE` (`409 DISPUTE_ALREADY_OPEN`, `409 TRADE_ALREADY_REVERSED`). |
| `DELETE` | `/api/disputes/:id` | Required (raiser) | Withdraw an `open` dispute (`409 DISPUTE_NOT_OPEN` otherwise; demonstrates real `DELETE` vs append-only ledger). |
| `PATCH` | `/api/disputes/:id/resolve` | Required (`operator`) | `{ action: "dismiss" \| "reverse", resolutionNote }`; `"reverse"` runs atomic append-only ledger reversal + wallet refund/clawback. |
| `GET` | `/api/certificates` | Required | List issued carbon certificates (residents scoped to self; operator sees all). |
| `GET` | `/api/certificates/summary` | Required | Zone-level grouped CO₂ certificate totals with `?minOffsetKg=` (`GROUP BY ... HAVING` equivalent). |
| `POST` | `/api/certificates/issue` | Required (`operator`) | Issue verified CO₂ certificate for `{ participantId, periodStart, periodEnd }` using zone tariff CO₂ factor (`409 NO_VERIFIED_GENERATION`, `409 CERTIFICATE_ALREADY_ISSUED` when the period overlaps an issued one). |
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
| `GET` | `/api/analytics/participants` | Required | Privacy-preserving hashed-alias summary (`P-XXXXXX`); self-only for participants, all-aliased for operators. |

## Deferred Database Parity Items (Groupmate)
- `mysqlTradeRepository.js`: exclude reversed trades from `listLedger()` summary totals and add `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` to `quote()`.
- `database/programmable/02_functions_and_procedures.sql`: validate `is_active = 1` inside `sp_execute_trade`.
- `database/docker-init/00_init.sh` & `05_coursework_privileges.sql`: grant `UPDATE` on `microgrid_zones` and `INSERT` on `participants` (needed for `POST /api/participants`) to `solargrid_app`.

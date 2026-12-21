# SolarGrid Ledger — API Contract (Implemented)

Base URL: `VITE_API_BASE_URL` (default `http://localhost:5000`, no trailing `/api`).

## Common Headers
- `Content-Type: application/json` for POST/PATCH requests with bodies.
- `X-Demo-Participant-Id: <id>` for demo actor identity (NOT production authentication).
- `Idempotency-Key: <8-128 chars [A-Za-z0-9_-]>` required on `POST /api/trades` and `POST /api/trades/execute`.

## Response Envelopes
**All** endpoints (including `/api/trades/*` and `/api/ledger/*`) return the unified envelope:
```json
{ "success": true, "data": {}, "meta": {} }
```
Errors across **all** endpoints return:
```json
{ "success": false, "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": [] } }
```
Trade execution endpoints also set the HTTP header `Idempotency-Replayed: true|false` (exposed via CORS).

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Process liveness (`status: "ok"`, `dataSource`, `isDemoData`). |
| `GET` | `/health/ready` | Database readiness (`200` when mock/MySQL connected; `503` if MySQL unreachable). |
| `GET` | `/api/zones` | List microgrid zones. |
| `GET` | `/api/zones/summary` | Subquery-first per-zone energy summary (`zoneId`, `from`, `to`, `status`). |
| `GET` | `/api/readings` | Paginated meter readings with zone & participant context. |
| `POST` | `/api/readings` | Create a meter reading (starts `unverified`; server validates bounds & uniqueness). |
| `PATCH` | `/api/readings/:id/verify` | Operator-only verification of an unverified reading (`403 OPERATOR_ONLY`, `409 ALREADY_VERIFIED`). |
| `GET` | `/api/participants` | List participants (`role`, `zoneId`, `q`, pagination) including `walletBalance`. |
| `GET` | `/api/participants/:id/listing-capacity` | Verified surplus, committed kWh, and available kWh. |
| `GET` | `/api/listings` | Filterable, sortable marketplace listings with derived effective status & `storedStatus`. |
| `GET` | `/api/listings/:id` | Single listing detail. |
| `POST` | `/api/listings` | Create listing (body: `quantityKwh`, `pricePerKwh`, `expiresAt`). |
| `PATCH` | `/api/listings/:id` | Update open listing owned by actor. |
| `PATCH` | `/api/listings/:id/cancel` | Cancel open listing owned by actor. |
| `POST` | `/api/trades/quote` | Server-computed trade quote with buyer wallet & projected balance (`listingId`, `quantityKwh`). |
| `POST` | `/api/trades` | Execute trade atomically with wallet debit/credit (alias: `POST /api/trades/execute`). |
| `POST` | `/api/trades/execute` | Execute trade atomically (requires `Idempotency-Key`). |
| `POST` | `/api/trades/:tradeId/reverse` | Operator-only append-only trade reversal (alias of `/api/ledger/:entryId/reverse`). |
| `GET` | `/api/trades` | List trades scoped to actor (`role=all|buyer|seller`). |
| `GET` | `/api/trades/:tradeId` | Fetch single trade scoped to actor (or operator). |
| `GET` | `/api/ledger` | Append-only ledger history (`P2P_TRADE` + `REVERSAL`) with summary for non-operators. |
| `POST` | `/api/ledger/:entryId/reverse` | Operator-only append-only reversal (requires non-empty `reason`; `409 ALREADY_REVERSED`). |
| `GET` | `/api/analytics/energy` | Energy generation/consumption time series & totals. |
| `GET` | `/api/analytics/trades` | Trade volume/value series & status summary. |
| `GET` | `/api/analytics/activity` | Marketplace listing activity series. |
| `GET` | `/api/analytics/zones` | Reconciled zone comparison report. |
| `GET` | `/api/analytics/participants` | Privacy-preserving participant summary (aliased for operators; self-only for participants). |

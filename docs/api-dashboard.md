# Energy Dashboard and Meter Monitoring API

Base path `/api`. JSON in and out. Dates are ISO 8601. All energy values are
**kWh**, with at most 3 decimal places. Envelopes follow the README contract.

```json
{ "success": true, "data": {}, "meta": {} }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [{ "field": "from", "message": "..." }] } }
```

`meta.dataSource` is `"mock"` and `meta.isDemoData` is `true` while the mock
repository is in use. The UI shows a "Demonstration data" notice from that flag.
All seeded values are fictional and deterministic; nothing is live sensor data.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Health check |
| GET | `/api/zones` | List zones |
| GET | `/api/zones/summary` | Per-zone totals, overall totals and period |
| GET | `/api/readings` | Readings, newest first, with participant and zone context |
| POST | `/api/readings` | Create a reading (always stored as `unverified`) |

### Filters (`/api/zones/summary`, `/api/readings`)

| Param | Rule |
| --- | --- |
| `zoneId` | positive integer; unknown zone gives 404 |
| `participantId` | readings only; positive integer; unknown gives 404 |
| `from`, `to` | `YYYY-MM-DD`, real calendar dates, **inclusive UTC days**; `from` must not be after `to`; either may be omitted |
| `status` | `verified` or `unverified` |
| `page`, `limit` | readings only; `page` >= 1, `limit` 1 to 100 (default 1 and 20) |

Unknown, repeated, empty or nested parameters return 400 `VALIDATION_ERROR`
listing every problem. Filtering on `status` and dates applies to totals and
tables alike.

### `GET /api/zones/summary` data

`period { from, to, firstReadingAt, lastReadingAt }`,
`totals { generatedKwh, consumedKwh, surplusKwh, readingCount, participantCount, zoneCount }`,
`zones[] { zoneId, name, location, capacityKw, gridStatus, participantCount, readingCount, generatedKwh, consumedKwh, surplusKwh }`.
`surplusKwh = generatedKwh - consumedKwh` and may be negative (a deficit).
An empty period returns 200 with zeros, every zone still listed.

### `POST /api/readings` body

`participantId`, `recordedAt` (ISO 8601 with time zone, not in the future),
`generatedKwh`, `consumedKwh` (0 to 10000), optional `batteryStateOfChargePct` (0 to 100).
`id`, `zoneId`, `netKwh` and `verificationStatus` are rejected: the server derives them.
Duplicate participant and time returns 409 `CONFLICT`. Success returns 201.

## Aggregation rule (no multiplied totals)

Readings are summed per zone **on their own** (single table). Participant
counts are a separate query. They are merged by zone id afterwards. Overall
totals are the sum of the zone rows. Joining readings to participants before
summing would repeat each reading once per joined row and inflate totals.
The future MySQL repository must keep this shape: aggregate `meter_readings`
in a subquery or CTE, then join to zones. Tests (`zonesSummary.test.js`) use
a zone with three participants and several readings so a fan-out bug fails.

## Assumptions to confirm before the database phase

The repo contained no schema or design system, so these were chosen and should be confirmed:
`gridStatus` in {online, degraded, offline}; roles {prosumer, consumer, operator};
verification in {verified, unverified}; a per-reading maximum of 10000 kWh;
inclusive-UTC-day filtering; new readings start `unverified`.

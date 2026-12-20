# Analytics & Reporting (Task 09)

Repository: https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App

Demo data only: all participants, readings, listings and trades are fictional. Energy is in kWh; money is in
"demo credits" (not real currency). A mock trade is a course demonstration, not a real settlement.

## Endpoints (GET, base `/api/analytics`)
| Path | Query | `data` shape |
|---|---|---|
| `/energy` | from, to, groupBy, zoneId | `{ periods[{periodStart,periodLabel,generatedKwh,consumedKwh,surplusKwh,readingCount}], totals }` |
| `/trades` | from, to, groupBy, zoneId | `{ periods[{...,tradedKwh,settlementAmount,tradeCount,averagePricePerKwh}], totals }` |
| `/activity` | from, to, groupBy, zoneId | `{ listingPeriods, listingStatusSummary, tradeStatusSummary, totals }` |
| `/zones` | from, to | `{ zones[...], totals }` |
| `/participants` | from, to, zoneId, limit(1-50) | `{ participants[{participantRef,...}] }` (aliases only) |

`from`/`to`: inclusive UTC dates (`YYYY-MM-DD`), default last 30 days, max 366 days. `groupBy`: day | week (Mon start) | month.
Errors: 400 VALIDATION_ERROR, 403 FORBIDDEN, 404 NOT_FOUND, 500 INTERNAL_ERROR, in the standard `{success:false,error}` shape.
`meta` always includes `demoData`, `demoLabel`, `from`, `to`, `groupBy`, `timezone`, `units`, `basis`, `generatedAt`.

## Counting rules
- Energy totals use **verified** readings only. Traded energy and settlement use **completed** ledger rows only.
- A trade's zone is the seller's zone. Participant "sold/bought" and "trades" count completed trades.
- Listing status counts are the current status of listings created within the range.

## No double counting (MySQL phase guidance)
Never join `meter_readings` to `energy_ledger` or `energy_listings` and then SUM. Pre-aggregate each table in
its own derived table/CTE, then join the small results on the zone or period key:

```sql
SELECT z.zone_id, z.name,
       COALESCE(r.generated_kwh, 0) AS generated_kwh,
       COALESCE(t.traded_kwh, 0)    AS traded_kwh
FROM microgrid_zones z
LEFT JOIN (SELECT zone_id, SUM(generated_kwh) AS generated_kwh
           FROM meter_readings
           WHERE verification_status = 'verified' AND reading_at >= ? AND reading_at < ?
           GROUP BY zone_id) r ON r.zone_id = z.zone_id
LEFT JOIN (SELECT zone_id, SUM(quantity_kwh) AS traded_kwh
           FROM energy_ledger
           WHERE status = 'completed' AND executed_at >= ? AND executed_at < ?
           GROUP BY zone_id) t ON t.zone_id = z.zone_id;
```
(Adjust column names to the confirmed schema. Use the half-open interval `>= from AND < to + 1 day`.)

## Privacy
Participant data is returned as hashed aliases (`REPORTING_ALIAS_SALT`). Names, emails and wallet balances are never
returned. Participants see only their own row; operators see aliased rows. The alias is pseudonymisation for a demo, not
strong anonymisation. In small groups, aliased rows may still be identifiable.

## Accessibility
Every chart has a text summary, an SVG title/description and a table view with captions, `scope` headers and units.
Loading, error (with retry) and empty states are announced via `role="status"` / `role="alert"`.

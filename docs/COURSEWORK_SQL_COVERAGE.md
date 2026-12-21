# SolarGrid Ledger — Coursework SQL Coverage Matrix

All SQL files target **MySQL 8.4** using the exact five-table schema in `database/tables/01_create_tables.sql` (`microgrid_zones`, `participants`, `meter_readings`, `energy_listings`, `energy_ledger`).

> **Verification note:** MySQL 8.4 is not installed in the current local execution environment (only MySQL Server 8.0 is present, with no configured `solargrid_admin` login-path). Therefore, live execution against MySQL 8.4 is marked **NOT RUN** below; all syntax has been reviewed carefully against MySQL 8.4 rules.

| # | SQL Topic | File | Query / Object | Expected Result | Verification Status |
|---|---|---|---|---|---|
| 1 | `CREATE` | `database/tables/01_create_tables.sql`, `database/queries/04_coursework_dml_and_transactions.sql` | 5 core tables + `tmp_energy_audit_note` | Creates InnoDB tables with constraints / temporary scratch table | NOT RUN (no MySQL 8.4) |
| 2 | `INSERT` | `database/seed/01_seed_demo_data.sql`, `database/queries/04_coursework_dml_and_transactions.sql` | Demo seed + temp table insert | 3 zones, 10 participants, 252 readings, 8 listings, 4 ledger rows | NOT RUN (no MySQL 8.4) |
| 3 | `SELECT` | `database/queries/03_coursework_queries.sql` | Q01–Q14 | Returns filtered/joined/aggregated projections | NOT RUN (no MySQL 8.4) |
| 4 | `UPDATE` | `database/queries/04_coursework_dml_and_transactions.sql` | Section 3 & 4 | Updates temp note row; rolls back listing price update | NOT RUN (no MySQL 8.4) |
| 5 | `DELETE` | `database/queries/04_coursework_dml_and_transactions.sql` | Section 3 | Deletes zone-2 temp note row (FKs protect real tables) | NOT RUN (no MySQL 8.4) |
| 6 | `WHERE` | `database/queries/03_coursework_queries.sql` | Q01, Q03, Q04, Q05 | Filters rows by status, stock, name, date, verification | NOT RUN (no MySQL 8.4) |
| 7 | `ORDER BY` | `database/queries/03_coursework_queries.sql` | Q01, Q06, Q07, Q11 | Deterministic sorting by price, surplus, timestamp, id | NOT RUN (no MySQL 8.4) |
| 8 | `DISTINCT` | `database/queries/03_coursework_queries.sql` | Q02 | Unique `(zone_id, role)` combinations | NOT RUN (no MySQL 8.4) |
| 9 | `LIKE` | `database/queries/03_coursework_queries.sql` | Q03 | Matches participants by name/email pattern | NOT RUN (no MySQL 8.4) |
| 10 | `IN` | `database/queries/03_coursework_queries.sql` | Q04 | Open/filled listings for seller IDs `(1, 7, 8)` | NOT RUN (no MySQL 8.4) |
| 11 | `COUNT` | `database/queries/03_coursework_queries.sql` | Q05, Q12 | 225 verified readings total (75 per zone) | NOT RUN (no MySQL 8.4) |
| 12 | `SUM` | `database/queries/03_coursework_queries.sql` | Q05, Q06, Q12 | Total generated/consumed/net kWh | NOT RUN (no MySQL 8.4) |
| 13 | `AVG` | `database/queries/03_coursework_queries.sql` | Q05 | Average verified daily generation per reading | NOT RUN (no MySQL 8.4) |
| 14 | `MIN` | `database/queries/03_coursework_queries.sql` | Q05 | Minimum verified daily consumption | NOT RUN (no MySQL 8.4) |
| 15 | `MAX` | `database/queries/03_coursework_queries.sql` | Q05 | Maximum verified daily generation | NOT RUN (no MySQL 8.4) |
| 16 | `GROUP BY` | `database/queries/03_coursework_queries.sql` | Q06, Q12 | Per-participant and per-zone aggregations | NOT RUN (no MySQL 8.4) |
| 17 | `HAVING` | `database/queries/03_coursework_queries.sql` | Q06 | Filters to prosumers with positive verified net surplus | NOT RUN (no MySQL 8.4) |
| 18 | `UNION` | `database/queries/03_coursework_queries.sql` | Q07 | Combined activity feed of open listings + P2P trades | NOT RUN (no MySQL 8.4) |
| 19 | `EXISTS` | `database/queries/03_coursework_queries.sql` | Q08 | Participants with at least one completed purchase | NOT RUN (no MySQL 8.4) |
| 20 | `NOT EXISTS` | `database/queries/03_coursework_queries.sql` | Q09 | Prosumers who have never posted a listing | NOT RUN (no MySQL 8.4) |
| 21 | `IN` (subquery) | `database/queries/03_coursework_queries.sql` | Q10 | Zones containing live open listings | NOT RUN (no MySQL 8.4) |
| 22 | `INNER JOIN` | `database/queries/03_coursework_queries.sql` | Q06, Q11, Q14 | Joins ledger to buyer, seller, and zone snapshot | NOT RUN (no MySQL 8.4) |
| 23 | `LEFT JOIN` | `database/queries/03_coursework_queries.sql` | Q12 | Zones joined to subquery-aggregated verified readings | NOT RUN (no MySQL 8.4) |
| 24 | Self-join | `database/queries/03_coursework_queries.sql` | Q13 | Trade rows paired with reversing entries via `reverses_ledger_id` | NOT RUN (no MySQL 8.4) |
| 25 | `CONCAT` | `database/queries/03_coursework_queries.sql` | Q14 | Formats display label combining name, role, zone | NOT RUN (no MySQL 8.4) |
| 26 | `UPPER` | `database/queries/03_coursework_queries.sql` | Q14 | Uppercases participant name | NOT RUN (no MySQL 8.4) |
| 27 | `LOWER` | `database/queries/03_coursework_queries.sql` | Q14 | Lowercases participant role | NOT RUN (no MySQL 8.4) |
| 28 | `LENGTH` / `CHAR_LENGTH` | `database/queries/03_coursework_queries.sql` | Q14 | Name character length and email byte length | NOT RUN (no MySQL 8.4) |
| 29 | Other string/numeric helpers | `database/queries/03_coursework_queries.sql`, `01_views.sql` | `COALESCE`, `ROUND` | Safe zero defaults and 2/3-decimal rounding | NOT RUN (no MySQL 8.4) |
| 30 | Views (3) | `database/programmable/01_views.sql` | `vw_zone_verified_energy_summary`, `vw_marketplace_active_listings`, `vw_energy_ledger_enriched` | Reusable read views without fan-out | NOT RUN (no MySQL 8.4) |
| 31 | Stored Procedure | `database/programmable/02_functions_and_procedures.sql` | `sp_execute_trade` | Atomic trade with `FOR UPDATE` & sorted lock order | NOT RUN (no MySQL 8.4) |
| 32 | User-Defined Functions (2) | `database/programmable/02_functions_and_procedures.sql` | `fn_participant_verified_surplus_kwh`, `fn_effective_listing_status` | Exact verified surplus and derived listing status | NOT RUN (no MySQL 8.4) |
| 33 | `START TRANSACTION` | `database/queries/04_coursework_dml_and_transactions.sql`, `02_functions_and_procedures.sql` | Sections 2–4 & `sp_execute_trade` | Begins atomic unit of work | NOT RUN (no MySQL 8.4) |
| 34 | `COMMIT` | `database/queries/04_coursework_dml_and_transactions.sql`, `02_functions_and_procedures.sql` | Sections 2–3 & `sp_execute_trade` | Persists completed unit of work | NOT RUN (no MySQL 8.4) |
| 35 | `ROLLBACK` | `database/queries/04_coursework_dml_and_transactions.sql`, `02_functions_and_procedures.sql` | Section 4 & `EXIT HANDLER` | Reverts staged changes cleanly | NOT RUN (no MySQL 8.4) |
| 36 | `CREATE USER` | `database/queries/05_coursework_privileges.sql` | `solargrid_app`, `solargrid_reader` | Creates accounts with password placeholders | NOT RUN (no MySQL 8.4) |
| 37 | `GRANT` | `database/queries/05_coursework_privileges.sql` | Table-level grants | Least-privilege access (`SELECT, INSERT` only on ledger) | NOT RUN (no MySQL 8.4) |
| 38 | `REVOKE` | `database/queries/05_coursework_privileges.sql` | Ledger revoke | Ensures app account cannot `UPDATE`/`DELETE` ledger | NOT RUN (no MySQL 8.4) |

## Execution Order

```bash
mysql --login-path=solargrid_admin < database/tables/00_create_database.sql
mysql --login-path=solargrid_admin < database/tables/01_create_tables.sql
mysql --login-path=solargrid_admin < database/tables/02_ledger_immutability_triggers.sql
mysql --login-path=solargrid_admin < database/seed/01_seed_demo_data.sql
mysql --login-path=solargrid_admin < database/programmable/01_views.sql
mysql --login-path=solargrid_admin < database/programmable/02_functions_and_procedures.sql
mysql --login-path=solargrid_admin --table < database/queries/01_verify_schema_and_seed.sql
mysql --login-path=solargrid_admin --table < database/queries/03_coursework_queries.sql
mysql --login-path=solargrid_admin --table < database/queries/04_coursework_dml_and_transactions.sql
```

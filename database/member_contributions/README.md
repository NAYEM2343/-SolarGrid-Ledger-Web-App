# Per-Member Database Contribution Files

Each of the five team members owns one core table from [`database/tables/01_create_tables.sql`](../tables/01_create_tables.sql) and maintains a standalone, safe-to-re-run SQL evidence file in this folder.

| Member | Table Owned | Contribution File | Suggested Branch |
| :--- | :--- | :--- | :--- |
| Member 1 | `microgrid_zones` | `member1_microgrid_zones.sql` | `db/m1-microgrid-zones` |
| Member 2 | `participants` | `member2_participants.sql` | `db/m2-participants` |
| Member 3 | `meter_readings` | `member3_meter_readings.sql` | `db/m3-meter-readings` |
| Member 4 | `energy_listings` | `member4_energy_listings.sql` | `db/m4-energy-listings` |
| Member 5 | `energy_ledger` | `member5_energy_ledger.sql` | `db/m5-energy-ledger` |

Every file contains five sections:
1. **(a)** Table design summary & `information_schema` constraints check
2. **(b)** Sample `INSERT` / `UPDATE` / `DELETE` wrapped in `START TRANSACTION ... ROLLBACK` (leaves demo seed untouched)
3. **(c)** Basic `SELECT` / `WHERE` / `ORDER BY`
4. **(d)** Multi-table `JOIN` with related tables
5. **(e)** Aggregate (`GROUP BY` / `HAVING`) or subquery (`EXISTS` / `IN`)

## Step-by-Step Git & Local MySQL Workflow

### 1. Create your branch from `main`
```bash
git checkout main
git pull origin main
git switch -c db/m1-microgrid-zones   # replace with your assigned branch above
```

### 2. Verify locally against MySQL 8.4
Start the database (using Docker Compose or a local MySQL 8.4 instance initialized in dependency order):
```bash
docker compose up -d mysql
```
Run your contribution file safely (changes are rolled back automatically):
```bash
mysql -h 127.0.0.1 -P 3306 -u root -p --table solargrid_ledger < database/member_contributions/member1_microgrid_zones.sql
```
*(Replace the filename with your own file. Capture terminal output screenshots for the final CSE 384 report.)*

### 3. Commit and open a Pull Request
```bash
git add database/member_contributions/member1_microgrid_zones.sql
git commit -m "feat(db): add member1 microgrid_zones SQL contribution"
git push -u origin db/m1-microgrid-zones
```
Open a Pull Request on GitHub targeting `main`, summarize the queries you tested, and request review from a teammate before merging.

> **Never commit `.env` files or real MySQL passwords.**

# SolarGrid Ledger — MySQL 8.4 Group Handoff Guide

This guide lets any teammate switch SolarGrid Ledger from `DATA_SOURCE=mock` to live **MySQL 8.4** using Docker, with zero frontend rewrites.

## 1. Start MySQL 8.4 with Docker Compose

From the repository root:

```bash
docker compose up -d
docker compose ps
```

Wait until the `solargrid-mysql` container reports **`healthy`**.

On first boot, `database/docker-init/00_init.sh` automatically executes the SQL files in strict deterministic order:
1. `database/tables/01_create_tables.sql`
2. `database/tables/02_ledger_immutability_triggers.sql`
3. `database/programmable/01_views.sql`
4. `database/programmable/02_functions_and_procedures.sql`
5. `database/seed/01_seed_demo_data.sql`

It also grants least-privilege access to `solargrid_app` (`SELECT`/`INSERT` only on `energy_ledger`).

## 2. Configure `backend/.env`

Copy `backend/.env.example` to `backend/.env` and set:

```env
DATA_SOURCE=mysql
DB_HOST=localhost
DB_PORT=3306
DB_USER=solargrid_app
DB_PASSWORD=change_me
DB_NAME=solargrid_ledger
DB_POOL_SIZE=10
```

## 3. Run the Shared Repository Contract Test Suite

```bash
# Default (mock mode)
cd backend
npx vitest run tests/repositoryContract.test.js

# Live MySQL 8.4 mode (against a fresh seeded database)
RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql npx vitest run tests/repositoryContract.test.js
```

On Windows PowerShell:

```powershell
$env:RUN_MYSQL_CONTRACT_TESTS="true"; $env:DATA_SOURCE="mysql"; npx vitest run tests/repositoryContract.test.js
```

## 4. Append-Only Ledger Trigger Smoke Test

Verify that `UPDATE` and `DELETE` on `energy_ledger` are rejected with **`SQLSTATE 45000`**:

```bash
docker exec -it solargrid-mysql mysql -u root -p solargrid_ledger -e "
  UPDATE energy_ledger SET reason = 'tamper' WHERE id = 1;
"
docker exec -it solargrid-mysql mysql -u root -p solargrid_ledger -e "
  DELETE FROM energy_ledger WHERE id = 1;
"
```

Both statements must fail with:
`ERROR 1644 (45000): energy_ledger is append-only: UPDATE/DELETE is not allowed`.

## 5. Verify in the UI

Start the backend and frontend, then open `http://localhost:5173/login`.
Check the top navigation bar readiness pill:
- **Mock mode:** `Mock API`
- **Live MySQL 8.4:** `MySQL Live`

> **Note:** Before testing `PATCH /api/zones/:id/status` in MySQL mode, add `GRANT UPDATE ON solargrid_ledger.microgrid_zones` to `'solargrid_app'` (see `README.md` → *Deferred Database Tasks*).

## Resetting the Database

To re-run initialization from scratch:

```bash
docker compose down -v
docker compose up -d
```

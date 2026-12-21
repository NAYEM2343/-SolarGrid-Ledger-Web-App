# SolarGrid Ledger — Setup Guide

## Prerequisites
- Node.js 20+ and npm
- MySQL 8.4 (optional if running in `DATA_SOURCE=mock` mode; required for `DATA_SOURCE=mysql`)

## 1. Install Dependencies
```bash
cd backend && npm install
cd ../frontend && npm install
```

## 2. Environment Configuration
Copy examples (never commit real `.env` files):
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```
In `backend/.env`:
- `DATA_SOURCE=mock` runs immediately with deterministic in-memory demo data.
- `DATA_SOURCE=mysql` connects via `mysql2` using `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_POOL_SIZE`. It never silently falls back to mock data.

In `frontend/.env`:
- `VITE_API_BASE_URL=http://localhost:5000`

## 3. MySQL 8.4 Database Setup (when running `DATA_SOURCE=mysql`)
Configure a login path once (password typed at hidden prompt, stored outside the repo):
```bash
mysql_config_editor set --login-path=solargrid_admin --host=localhost --port=3306 --user=<admin_user> --password
```
Run scripts in exact order from the repository root:
```bash
mysql --login-path=solargrid_admin < database/tables/00_create_database.sql
mysql --login-path=solargrid_admin < database/tables/01_create_tables.sql
mysql --login-path=solargrid_admin < database/tables/02_ledger_immutability_triggers.sql
mysql --login-path=solargrid_admin < database/seed/01_seed_demo_data.sql
mysql --login-path=solargrid_admin < database/programmable/01_views.sql
mysql --login-path=solargrid_admin < database/programmable/02_functions_and_procedures.sql
mysql --login-path=solargrid_admin --table < database/queries/01_verify_schema_and_seed.sql
```
On Windows PowerShell (where `<` redirection is unsupported), use `cmd.exe` or run `SOURCE database/...;` inside the `mysql` client.

## 4. Start Services
Terminal 1 (backend):
```bash
cd backend && npm run dev
```
Terminal 2 (frontend):
```bash
cd frontend && npm run dev
```
Open `http://localhost:5173`. Check `http://localhost:5000/health` (liveness) and `http://localhost:5000/health/ready` (DB readiness).

## 5. Run Tests & Production Build
```bash
cd backend && npm test && npm run test:analytics
cd frontend && npm test && npm run build
```

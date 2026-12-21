#!/usr/bin/env bash
set -euo pipefail

DB_ROOT="/opt/solargrid-db"
DB_NAME="${MYSQL_DATABASE:-solargrid_ledger}"

echo "[solargrid-init] Initializing ${DB_NAME} in strict deterministic order..."

SQL_FILES=(
  "${DB_ROOT}/tables/01_create_tables.sql"
  "${DB_ROOT}/tables/02_ledger_immutability_triggers.sql"
  "${DB_ROOT}/programmable/01_views.sql"
  "${DB_ROOT}/programmable/02_functions_and_procedures.sql"
  "${DB_ROOT}/seed/01_seed_demo_data.sql"
)

for sql_file in "${SQL_FILES[@]}"; do
  if [[ -f "${sql_file}" ]]; then
    echo "[solargrid-init] Applying ${sql_file}..."
    mysql --protocol=socket -u root -p"${MYSQL_ROOT_PASSWORD}" "${DB_NAME}" < "${sql_file}"
  else
    echo "[solargrid-init] Skipping missing file: ${sql_file}" >&2
  fi
done

# Ensure the least-privilege app user can read/write operational tables,
# DELETE unverified meter_readings, execute stored procedures/UDFs, read views,
# and ONLY SELECT/INSERT on the append-only energy_ledger table.
if [[ -n "${MYSQL_USER:-}" ]]; then
  echo "[solargrid-init] Applying least-privilege grants for ${MYSQL_USER}..."
  mysql --protocol=socket -u root -p"${MYSQL_ROOT_PASSWORD}" <<SQL
GRANT SELECT ON \`${DB_NAME}\`.microgrid_zones TO '${MYSQL_USER}'@'%';
GRANT SELECT, UPDATE ON \`${DB_NAME}\`.participants TO '${MYSQL_USER}'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON \`${DB_NAME}\`.meter_readings TO '${MYSQL_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${DB_NAME}\`.energy_listings TO '${MYSQL_USER}'@'%';
GRANT SELECT, INSERT ON \`${DB_NAME}\`.energy_ledger TO '${MYSQL_USER}'@'%';
GRANT SELECT ON \`${DB_NAME}\`.vw_zone_verified_energy_summary TO '${MYSQL_USER}'@'%';
GRANT SELECT ON \`${DB_NAME}\`.vw_marketplace_active_listings TO '${MYSQL_USER}'@'%';
GRANT SELECT ON \`${DB_NAME}\`.vw_energy_ledger_enriched TO '${MYSQL_USER}'@'%';
GRANT EXECUTE ON \`${DB_NAME}\`.* TO '${MYSQL_USER}'@'%';
FLUSH PRIVILEGES;
SQL
fi

echo "[solargrid-init] Initialization complete."

import mysql from 'mysql2/promise';

/**
 * Creates a single shared mysql2 connection pool for the application.
 *
 * Key safety choices:
 *   - decimalNumbers: false keeps DECIMAL columns as exact strings (no float drift)
 *   - timezone: 'Z' and session time_zone = '+00:00' keep DATETIME(3) strictly UTC
 *   - waitForConnections: true queues bursts cleanly up to queueLimit
 */
export function createMysqlPool(dbConfig) {
  const pool = mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    waitForConnections: true,
    connectionLimit: dbConfig.poolSize ?? 10,
    queueLimit: 0,
    timezone: 'Z',
    decimalNumbers: false,
    namedPlaceholders: false,
  });

  // Ensure every physical connection writes CURRENT_TIMESTAMP(3) in UTC.
  if (pool.pool && typeof pool.pool.on === 'function') {
    pool.pool.on('connection', (conn) => {
      conn.query("SET time_zone = '+00:00'");
    });
  }

  return pool;
}

/**
 * Executes a callback with a single acquired connection and guarantees release.
 */
export async function withConnection(pool, fn) {
  const conn = await pool.getConnection();
  try {
    return await fn(conn);
  } finally {
    conn.release();
  }
}

/**
 * Checks connectivity without exposing credentials or internal stack traces.
 */
export async function checkDatabaseConnection(pool) {
  try {
    const [rows] = await pool.query('SELECT 1 AS ok, @@session.time_zone AS timeZone');
    return {
      ok: true,
      timeZone: rows?.[0]?.timeZone ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      code: err?.code ?? 'DB_CONNECTION_ERROR',
      message: 'Unable to connect to MySQL database.',
    };
  }
}

import {
  DEFAULT_MAX_PRICE_PER_KWH,
  DEFAULT_MIN_PRICE_PER_KWH,
} from './bdAssumptions.js';

const DATA_SOURCES = ['mock', 'mysql'];

// Pure function of the environment so tests can pass their own values.
// server.js loads backend/.env (via dotenv) before calling this.
export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT ?? '5000', 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${env.PORT}". Use a number from 1 to 65535.`);
  }

  const dataSource = env.DATA_SOURCE ?? 'mock';
  if (!DATA_SOURCES.includes(dataSource)) {
    throw new Error(
      `Invalid DATA_SOURCE "${dataSource}". Use one of: ${DATA_SOURCES.join(', ')}.`,
    );
  }

  const corsOrigin = (env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const dbPort = Number.parseInt(env.DB_PORT ?? '3306', 10);
  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    throw new Error(`Invalid DB_PORT "${env.DB_PORT}". Use a number from 1 to 65535.`);
  }

  const poolSize = Number.parseInt(env.DB_POOL_SIZE ?? '10', 10);
  if (!Number.isInteger(poolSize) || poolSize < 1 || poolSize > 100) {
    throw new Error(`Invalid DB_POOL_SIZE "${env.DB_POOL_SIZE}". Use a number from 1 to 100.`);
  }

  const db = {
    host: env.DB_HOST ?? '127.0.0.1',
    port: dbPort,
    user: env.DB_USER ?? '',
    password: env.DB_PASSWORD ?? '',
    database: env.DB_NAME ?? 'solargrid_ledger',
    poolSize,
  };

  if (dataSource === 'mysql') {
    const missing = [];
    if (!db.host) missing.push('DB_HOST');
    if (!db.user) missing.push('DB_USER');
    if (!db.database) missing.push('DB_NAME');
    if (missing.length > 0) {
      throw new Error(
        `DATA_SOURCE=mysql requires the following environment variables: ${missing.join(', ')}.`,
      );
    }
  }

  const nodeEnv = env.NODE_ENV ?? 'development';
  const autoTelemetryEnabled =
    nodeEnv === 'test'
      ? false
      : env.AUTO_TELEMETRY_ENABLED === undefined
        ? true
        : !['false', '0', 'no', 'off'].includes(String(env.AUTO_TELEMETRY_ENABLED).trim().toLowerCase());
  const rawAutoInterval = Number.parseInt(env.AUTO_TELEMETRY_INTERVAL_SEC ?? '30', 10);
  const autoTelemetryIntervalSec = Number.isFinite(rawAutoInterval)
    ? Math.min(300, Math.max(10, rawAutoInterval))
    : 30;
  const rawAutoMaxTicks = Number.parseInt(env.AUTO_TELEMETRY_MAX_TICKS ?? '40', 10);
  const autoTelemetryMaxTicks =
    Number.isFinite(rawAutoMaxTicks) && rawAutoMaxTicks > 0 ? Math.min(1000, rawAutoMaxTicks) : 40;

  const rawMinPrice = Number(env.TARIFF_MIN_PRICE_BDT ?? DEFAULT_MIN_PRICE_PER_KWH);
  const rawMaxPrice = Number(env.TARIFF_MAX_PRICE_BDT ?? DEFAULT_MAX_PRICE_PER_KWH);
  const minPricePerKwh = Number.isFinite(rawMinPrice) && rawMinPrice > 0 ? rawMinPrice : DEFAULT_MIN_PRICE_PER_KWH;
  const maxPricePerKwh =
    Number.isFinite(rawMaxPrice) && rawMaxPrice > minPricePerKwh ? rawMaxPrice : DEFAULT_MAX_PRICE_PER_KWH;

  return {
    port,
    nodeEnv,
    corsOrigin,
    dataSource,
    db,
    reportingAliasSalt: env.REPORTING_ALIAS_SALT ?? 'change-me-demo-salt',
    tariffLimits: {
      minPricePerKwh,
      maxPricePerKwh,
    },
    autoTelemetry: {
      enabled: autoTelemetryEnabled,
      intervalSec: autoTelemetryIntervalSec,
      maxTicks: autoTelemetryMaxTicks,
    },
  };
}

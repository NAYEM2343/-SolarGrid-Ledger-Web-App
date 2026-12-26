import 'dotenv/config';
import { createApp } from './app.js';
import { checkDatabaseConnection } from './config/db.js';
import { loadConfig } from './config/env.js';
import { createRepositories } from './repositories/index.js';

async function start() {
  const config = loadConfig();
  const {
    energy: repository,
    marketplace: marketplaceRepository,
    operations: operationsRepository,
    tradeSeed,
    tradeService,
    pool,
  } = createRepositories(config);

  if (config.dataSource === 'mysql') {
    const dbCheck = await checkDatabaseConnection(pool);
    if (!dbCheck.ok) {
      console.error(
        `[startup] ${dbCheck.message} (code: ${dbCheck.code}). Check DB_* settings in backend/.env. Never falling back to mock data.`,
      );
      await pool.end().catch(() => undefined);
      process.exit(1);
    }
    console.log(`[startup] Connected to MySQL (${config.db.database}, session time_zone=${dbCheck.timeZone})`);
  }

  const app = createApp({
    repository,
    marketplaceRepository,
    operationsRepository,
    tradeSeed,
    tradeService,
    dbPool: pool,
    config,
  });

  const server = app.listen(config.port, () => {
    const note = repository.isDemoData ? ' (demonstration data)' : '';
    console.log(
      `SolarGrid Ledger API listening on http://localhost:${config.port} [${config.dataSource}${note}]`,
    );
    app.locals.simulatorService?.startAutomaticFeed({
      enabled: config.autoTelemetry?.enabled,
      intervalSec: config.autoTelemetry?.intervalSec,
      maxTicks: config.autoTelemetry?.maxTicks,
    });
  });

  const shutdown = async () => {
    app.locals.simulatorService?.shutdown();
    server.close();
    if (pool) await pool.end().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[startup] Fatal configuration error:', err.message);
  process.exit(1);
});

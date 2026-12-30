import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { checkDatabaseConnection } from './config/db.js';
import { createDemoIdentity } from './middleware/demoIdentity.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createDefaultReportingRouter } from './modules/analytics/reporting/index.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createCertificatesRouter } from './modules/certificates/certificates.routes.js';
import { createDisputesRouter } from './modules/disputes/disputes.routes.js';
import { createListingsController } from './modules/listings/listings.controller.js';
import { createListingsRouter } from './modules/listings/listings.routes.js';
import { createListingsService } from './modules/listings/listings.service.js';
import { createMaintenanceRouter } from './modules/maintenance/maintenance.routes.js';
import { createMetersRouter } from './modules/meters/meters.routes.js';
import { createParticipantsController } from './modules/participants/participants.controller.js';
import { createParticipantsRouter } from './modules/participants/participants.routes.js';
import { createParticipantsService } from './modules/participants/participants.service.js';
import { createReadingsController } from './modules/readings/readings.controller.js';
import { createReadingsRouter } from './modules/readings/readings.routes.js';
import { createReadingsService } from './modules/readings/readings.service.js';
import { createTariffsRouter } from './modules/tariffs/tariffs.routes.js';
import { createTradeService } from './modules/trades/trade.service.js';
import { createLedgerRouter, createTradesRouter } from './modules/trades/trades.routes.js';
import { createWalletsRouter } from './modules/wallets/wallets.routes.js';
import { createZonesController } from './modules/zones/zones.controller.js';
import { createZonesRouter } from './modules/zones/zones.routes.js';
import { createZonesService } from './modules/zones/zones.service.js';
import { createMockMarketplaceRepository } from './repositories/mock/mockMarketplaceRepository.js';
import { createMockTradeStore } from './repositories/mock/mockTradeStore.js';
import { createSimulatorRouter } from './simulator/simulator.routes.js';
import { createSimulatorService } from './simulator/simulator.service.js';
import { DEMO_IDENTITY_HEADER } from './shared/constants.js';
import { errorBody, sendSuccess } from './shared/httpResponse.js';

// Builds the Express app. Everything it needs is passed in, so tests can
// supply their own repository, config, clock, db pool and logger.
export function createApp({
  repository,
  marketplaceRepository,
  operationsRepository = null,
  tradeSeed = null,
  tradeService: suppliedTradeService = null,
  simulatorService: suppliedSimulatorService = null,
  dbPool = null,
  config,
  clock = () => new Date(),
  logger = console,
}) {
  const marketRepo =
    marketplaceRepository ??
    createMockMarketplaceRepository({ energyRepository: repository, now: clock() });
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', DEMO_IDENTITY_HEADER, 'Idempotency-Key'],
      exposedHeaders: ['Idempotency-Replayed'],
    }),
  );
  if (config.nodeEnv !== 'test') app.use(morgan('dev'));
  app.use(express.json({ limit: '10kb' }));

  // Liveness: confirms the Express process is running.
  app.get('/health', (req, res) => {
    sendSuccess(res, {
      data: { status: 'ok' },
      meta: { dataSource: repository.dataSource, isDemoData: repository.isDemoData },
    });
  });

  // Readiness: distinguishes application health from database connectivity.
  app.get('/health/ready', async (req, res) => {
    if (repository.dataSource === 'mock') {
      return sendSuccess(res, {
        data: { status: 'ready', database: 'mock' },
        meta: { dataSource: repository.dataSource, isDemoData: repository.isDemoData },
      });
    }
    if (!dbPool) {
      return res
        .status(503)
        .json(errorBody('DB_UNAVAILABLE', 'Database pool is not configured.'));
    }
    const check = await checkDatabaseConnection(dbPool);
    if (!check.ok) {
      return res
        .status(503)
        .json(errorBody(check.code ?? 'DB_UNAVAILABLE', check.message));
    }
    return sendSuccess(res, {
      data: { status: 'ready', database: 'connected', timeZone: check.timeZone },
      meta: { dataSource: repository.dataSource, isDemoData: repository.isDemoData },
    });
  });

  const readingsService = createReadingsService(repository, { operationsRepository });
  const zonesController = createZonesController(
    createZonesService(repository, { operationsRepository, clock }),
  );
  const readingsController = createReadingsController({
    service: readingsService,
    clock,
  });
  const simulatorService =
    suppliedSimulatorService ??
    createSimulatorService({
      repository,
      readingsService,
      operationsRepository,
      nodeEnv: config.nodeEnv,
      clock,
      logger,
    });
  app.locals.simulatorService = simulatorService;

  const identity = createDemoIdentity(repository, {
    sessionSecret: config.sessionSecret,
    allowDemoHeader: config.allowDemoHeader ?? config.nodeEnv === 'test',
    clock,
  });
  const listingsController = createListingsController({
    service: createListingsService({
      marketplaceRepository: marketRepo,
      energyRepository: repository,
      operationsRepository,
      clock,
    }),
    clock,
  });
  const participantsController = createParticipantsController(
    createParticipantsService({ energyRepository: repository, marketplaceRepository: marketRepo, clock }),
  );

  // Use the supplied MySQL trade service when running in mysql mode; otherwise use mock store.
  let tradeStore = null;
  let tradeService = suppliedTradeService;
  if (!tradeService) {
    tradeStore = createMockTradeStore({
      listingPort: {
        runExclusive: marketRepo.runExclusive,
        read: marketRepo.readRaw,
        write: marketRepo.writeRaw,
      },
      walletPort:
        typeof repository.readWalletBalance === 'function' &&
        typeof repository.writeWalletBalance === 'function'
          ? {
              readBalance: repository.readWalletBalance,
              writeBalance: repository.writeWalletBalance,
            }
          : null,
      walletTxPort:
        operationsRepository && typeof operationsRepository.appendWalletTransactionsSync === 'function'
          ? {
              append: (entries) => operationsRepository.appendWalletTransactionsSync(entries),
            }
          : null,
      initialTrades: tradeSeed?.initialTrades ?? [],
      initialLedger: tradeSeed?.initialLedger ?? [],
    });
    tradeService = createTradeService({
      store: tradeStore,
      participants: { get: (id) => repository.getParticipantSync(id) },
      zones: {
        get: (id) =>
          typeof repository.getZoneSync === 'function' ? repository.getZoneSync(id) : null,
      },
      clock,
    });
  }

  const tradeSourceMeta = () => ({
    dataSource: repository.dataSource,
    isDemoData: repository.isDemoData,
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      energyRepository: repository,
      identity,
      demoMode: config.demoMode ?? false,
      sessionSecret: config.sessionSecret,
      clock,
      ...(config.authMaxFailedAttempts ? { maxFailedAttempts: config.authMaxFailedAttempts } : {}),
    }),
  );
  app.use(
    '/api/admin',
    createAdminRouter({
      energyRepository: repository,
      marketplaceRepository: marketRepo,
      operationsRepository,
      tradeStore,
      dbPool,
      identity,
      clock,
    }),
  );
  app.use(
    '/api/zones',
    createZonesRouter(zonesController, identity, {
      energyRepository: repository,
      operationsRepository,
    }),
  );
  app.use('/api/listings', createListingsRouter(listingsController, identity));
  app.use('/api/participants', createParticipantsRouter(participantsController, identity));
  app.use('/api/readings', createReadingsRouter(readingsController, identity));
  app.use('/api/simulator', createSimulatorRouter({ simulatorService, identity }));
  if (operationsRepository) {
    app.use('/api/meters', createMetersRouter({ operationsRepository, identity, clock }));
    app.use(
      '/api/tariffs',
      createTariffsRouter({
        operationsRepository,
        identity,
        tariffLimits: config.tariffLimits ?? null,
      }),
    );
    app.use('/api/wallets', createWalletsRouter({ operationsRepository, tradeService, identity }));
    app.use(
      '/api/maintenance',
      createMaintenanceRouter({ operationsRepository, energyRepository: repository, identity, clock }),
    );
    app.use(
      '/api/disputes',
      createDisputesRouter({
        operationsRepository,
        energyRepository: repository,
        tradeStore,
        tradeService,
        identity,
        clock,
      }),
    );
    app.use(
      '/api/certificates',
      createCertificatesRouter({ operationsRepository, energyRepository: repository, identity, clock }),
    );
  }
  app.use(
    '/api/trades',
    identity.optional,
    createTradesRouter({ tradeService, sourceMeta: tradeSourceMeta }),
  );
  app.use(
    '/api/ledger',
    identity.optional,
    createLedgerRouter({ tradeService, sourceMeta: tradeSourceMeta }),
  );
  // Participant summaries need a known actor: without this, the reporting router's
  // no-actor fallback treats an anonymous request as an operator outside production.
  app.use('/api/analytics/participants', identity.required);
  app.use(
    '/api/analytics',
    identity.optional,
    createDefaultReportingRouter({
      repository,
      marketplaceRepository: marketRepo,
      tradeStore,
      tradeService,
      dbPool,
      aliasSalt: config.reportingAliasSalt,
      clock,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger }));

  return app;
}

import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { createDemoIdentity } from './middleware/demoIdentity.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createDefaultReportingRouter } from './modules/analytics/reporting/index.js';
import { createListingsController } from './modules/listings/listings.controller.js';
import { createListingsRouter } from './modules/listings/listings.routes.js';
import { createListingsService } from './modules/listings/listings.service.js';
import { createParticipantsController } from './modules/participants/participants.controller.js';
import { createParticipantsRouter } from './modules/participants/participants.routes.js';
import { createParticipantsService } from './modules/participants/participants.service.js';
import { createReadingsController } from './modules/readings/readings.controller.js';
import { createReadingsRouter } from './modules/readings/readings.routes.js';
import { createReadingsService } from './modules/readings/readings.service.js';
import { createTradeService } from './modules/trades/trade.service.js';
import { createLedgerRouter, createTradesRouter } from './modules/trades/trades.routes.js';
import { createZonesController } from './modules/zones/zones.controller.js';
import { createZonesRouter } from './modules/zones/zones.routes.js';
import { createZonesService } from './modules/zones/zones.service.js';
import { createMockMarketplaceRepository } from './repositories/mock/mockMarketplaceRepository.js';
import { createMockTradeStore } from './repositories/mock/mockTradeStore.js';
import { DEMO_IDENTITY_HEADER } from './shared/constants.js';
import { sendSuccess } from './shared/httpResponse.js';

// Builds the Express app. Everything it needs is passed in, so tests can
// supply their own repository, config, clock and logger.
export function createApp({
  repository,
  marketplaceRepository,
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
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', DEMO_IDENTITY_HEADER, 'Idempotency-Key'],
    }),
  );
  if (config.nodeEnv !== 'test') app.use(morgan('dev'));
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (req, res) => {
    sendSuccess(res, {
      data: { status: 'ok' },
      meta: { dataSource: repository.dataSource, isDemoData: repository.isDemoData },
    });
  });

  const zonesController = createZonesController(createZonesService(repository));
  const readingsController = createReadingsController({
    service: createReadingsService(repository),
    clock,
  });

  const identity = createDemoIdentity(repository);
  const listingsController = createListingsController({
    service: createListingsService({ marketplaceRepository: marketRepo, clock }),
    clock,
  });
  const participantsController = createParticipantsController(
    createParticipantsService({ energyRepository: repository, marketplaceRepository: marketRepo, clock }),
  );
  const tradeStore = createMockTradeStore({
    listingPort: {
      runExclusive: marketRepo.runExclusive,
      read: marketRepo.readRaw,
      write: marketRepo.writeRaw,
    },
  });
  const tradeService = createTradeService({
    store: tradeStore,
    participants: { get: (id) => repository.getParticipantSync(id) },
    clock,
  });

  app.use('/api/zones', createZonesRouter(zonesController));
  app.use('/api/listings', createListingsRouter(listingsController, identity));
  app.use('/api/participants', createParticipantsRouter(participantsController));
  app.use('/api/readings', createReadingsRouter(readingsController));
  app.use('/api/trades', identity.optional, createTradesRouter({ tradeService }));
  app.use('/api/ledger', identity.optional, createLedgerRouter({ tradeService }));
  app.use(
    '/api/analytics',
    identity.optional,
    createDefaultReportingRouter({
      repository,
      marketplaceRepository: marketRepo,
      tradeStore,
      clock,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger }));

  return app;
}

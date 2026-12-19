import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createReadingsController } from './modules/readings/readings.controller.js';
import { createReadingsRouter } from './modules/readings/readings.routes.js';
import { createReadingsService } from './modules/readings/readings.service.js';
import { createZonesController } from './modules/zones/zones.controller.js';
import { createZonesRouter } from './modules/zones/zones.routes.js';
import { createZonesService } from './modules/zones/zones.service.js';
import { sendSuccess } from './shared/httpResponse.js';

// Builds the Express app. Everything it needs is passed in, so tests can
// supply their own repository, config, clock and logger.
export function createApp({
  repository,
  config,
  clock = () => new Date(),
  logger = console,
}) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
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

  app.use('/api/zones', createZonesRouter(zonesController));
  app.use('/api/readings', createReadingsRouter(readingsController));

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger }));

  return app;
}

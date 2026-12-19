import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import config from './config/env.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';
import healthRoutes from './modules/health/health.routes.js';
import devRoutes from './modules/dev/dev.routes.js';

const app = express();

// Trust proxy headers when deployed behind a reverse proxy / load balancer.
app.set('trust proxy', 1);

app.use(helmet());

// CORS is restricted to exactly one configured frontend origin. There is no
// wildcard fallback: an unset/invalid FRONTEND_ORIGIN fails fast at boot
// (see config/env.js), it never silently opens up to "*".
app.use(
  cors({
    origin: config.frontendOrigin,
    credentials: true,
  })
);

// morgan's 'dev' format logs method/path/status/response-time only — it
// never logs request bodies, headers, or env values, so it stays safe even
// once auth tokens or DB credentials are introduced.
app.use(morgan(config.isTest ? 'tiny' : 'dev', { skip: () => config.isTest }));

// JSON body parsing with a conservative size limit to reduce the risk of
// oversized-payload abuse. Raise this deliberately per-route later if a
// domain module (e.g. bulk meter-reading import) needs more.
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// --- Routes -----------------------------------------------------------
// Every domain module is mounted under /api so the base path matches the
// documented API contract. Add new modules here as they are built
// (zones, participants, readings, listings, trades, analytics...).
app.use('/api', healthRoutes);

// Dev/test-only reset endpoint for the mock repository layer. Never mounted
// in production — this is the single gate that decides that (see
// modules/dev/dev.routes.js docstring).
if (!config.isProduction) {
  app.use('/api', devRoutes);
}

// --- 404 + centralized error handling (must stay last, in this order) ---
app.use(notFound);
app.use(errorHandler);

export default app;

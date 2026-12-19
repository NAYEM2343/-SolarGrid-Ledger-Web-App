import dotenv from 'dotenv';

dotenv.config();

/**
 * Centralized, validated environment configuration.
 *
 * Fails fast on boot if required values are missing or malformed, so a
 * misconfigured deployment never silently falls back to unsafe defaults
 * (e.g. an open CORS origin). Never log the resolved config object
 * wholesale once real secrets (DB credentials, API keys) are added here —
 * log only the individual non-secret fields a human needs (NODE_ENV, PORT,
 * frontendOrigin).
 */

const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);

function readPort(raw) {
  if (raw === undefined || raw === '') return 4000;
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `Invalid PORT "${raw}": expected an integer between 1 and 65535.`
    );
  }
  return port;
}

function readNodeEnv(raw) {
  const value = (raw || 'development').trim();
  if (!VALID_NODE_ENVS.has(value)) {
    throw new Error(
      `Invalid NODE_ENV "${raw}": expected one of ${[...VALID_NODE_ENVS].join(', ')}.`
    );
  }
  return value;
}

function readFrontendOrigin(raw, nodeEnv) {
  const value = (raw || '').trim();

  if (!value) {
    if (nodeEnv === 'production') {
      throw new Error(
        'FRONTEND_ORIGIN is required in production. Set it to the deployed frontend origin (e.g. https://app.example.com).'
      );
    }
    // Safe local-development default. Matches the Vite dev server default
    // port used by the frontend module in this repository.
    return 'http://localhost:5173';
  }

  try {
    const parsed = new URL(value);
    if (parsed.pathname !== '/' && parsed.pathname !== '') {
      throw new Error('must not include a path');
    }
    return value.replace(/\/+$/, '');
  } catch {
    throw new Error(
      `Invalid FRONTEND_ORIGIN "${raw}": expected a bare origin like "http://localhost:5173" (no path, no trailing slash).`
    );
  }
}

function loadConfig() {
  const nodeEnv = readNodeEnv(process.env.NODE_ENV);
  const port = readPort(process.env.PORT);
  const frontendOrigin = readFrontendOrigin(process.env.FRONTEND_ORIGIN, nodeEnv);

  return Object.freeze({
    nodeEnv,
    port,
    frontendOrigin,
    isProduction: nodeEnv === 'production',
    isDevelopment: nodeEnv === 'development',
    isTest: nodeEnv === 'test',
  });
}

let config;
try {
  config = loadConfig();
} catch (err) {
  // Intentionally synchronous/fatal: an invalid environment should stop the
  // process before it ever starts accepting traffic.
  console.error(`[env] Configuration error: ${err.message}`);
  process.exit(1);
}

export default config;

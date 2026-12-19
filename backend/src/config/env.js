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

  return {
    port,
    nodeEnv: env.NODE_ENV ?? 'development',
    corsOrigin,
    dataSource,
  };
}

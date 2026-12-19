import app from './app.js';
import config from './config/env.js';

const server = app.listen(config.port, () => {
  // Only non-secret, operational fields are logged.
  console.log(
    `[server] SolarGrid Ledger API listening on port ${config.port} (env: ${config.nodeEnv}, cors origin: ${config.frontendOrigin})`
  );
});

function shutdown(signal) {
  console.log(`[server] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log('[server] Closed all connections. Bye.');
    process.exit(0);
  });

  // Force-exit if close() hangs (e.g. a lingering connection).
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export default server;

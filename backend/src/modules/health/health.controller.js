import config from '../../config/env.js';
import { sendSuccess } from '../../shared/apiResponse.js';

const startedAt = Date.now();

export function getHealth(req, res) {
  return sendSuccess(res, {
    data: {
      status: 'ok',
      service: 'solargrid-ledger-backend',
      environment: config.nodeEnv,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    },
  });
}

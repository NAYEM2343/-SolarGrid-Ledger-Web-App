import { Router } from 'express';
import { requireRole } from '../middleware/requireRole.js';
import { sendSuccess } from '../shared/httpResponse.js';

// Mounted at /api/simulator.
// Read-only status endpoint for the automatic background smart-meter feed.
// Manual start/stop/tick/generate-self HTTP triggers have been removed.
export function createSimulatorRouter({ simulatorService, identity }) {
  const router = Router();

  router.get(
    '/status',
    identity.required,
    requireRole('prosumer', 'consumer', 'operator'),
    (_req, res) => {
      sendSuccess(res, simulatorService.getStatus());
    },
  );

  return router;
}

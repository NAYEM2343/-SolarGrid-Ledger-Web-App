import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireRole } from '../middleware/requireRole.js';
import { AppError } from '../shared/errors.js';
import { sendSuccess } from '../shared/httpResponse.js';

// Mounted at /api/simulator.
//   GET  /status         prosumer, consumer, operator — inspect simulator status
//   POST /start          operator only — start automated grid-wide telemetry ticks
//   POST /stop           operator only — stop automated grid-wide telemetry ticks
//   POST /tick           operator only — generate 1 immediate grid-wide batch (unverified)
//   POST /generate-self  prosumer, consumer — generate 1 reading strictly for req.actor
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

  router.post(
    '/start',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      sendSuccess(res, await simulatorService.start(req.body ?? {}));
    }),
  );

  router.post(
    '/stop',
    identity.required,
    requireRole('operator'),
    (_req, res) => {
      sendSuccess(res, simulatorService.stop());
    },
  );

  router.post(
    '/tick',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      sendSuccess(res, await simulatorService.runGridTick(req.body ?? {}), 201);
    }),
  );

  router.post(
    '/generate-self',
    identity.required,
    asyncHandler(async (req, res) => {
      if (req.actor?.role === 'operator') {
        throw new AppError(
          403,
          'OPERATOR_NO_METER',
          'Operators do not own smart meters; sign in as a prosumer or consumer.',
        );
      }
      sendSuccess(res, await simulatorService.generateForParticipant(req.actor, req.body ?? {}), 201);
    }),
  );

  return router;
}

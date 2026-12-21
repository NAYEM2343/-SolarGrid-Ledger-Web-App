import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';

// Mounted at /api/zones.
//   GET   /             list zones
//   GET   /summary      zone-level energy summary and totals
//   PATCH /:id/status   operator-only update of microgrid_zones.grid_status
export function createZonesRouter(controller, identity = null) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.get('/summary', asyncHandler(controller.summary));
  if (identity?.required) {
    router.patch('/:id/status', identity.required, requireRole('operator'), asyncHandler(controller.updateStatus));
  } else {
    router.patch('/:id/status', asyncHandler(controller.updateStatus));
  }
  return router;
}

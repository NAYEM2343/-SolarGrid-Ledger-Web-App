import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/zones.
//   GET /          list zones
//   GET /summary   zone-level energy summary and totals
export function createZonesRouter(controller) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.get('/summary', asyncHandler(controller.summary));
  return router;
}

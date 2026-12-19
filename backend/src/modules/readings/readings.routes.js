import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/readings.
//   GET /    list readings with filters and pagination
//   POST /   create a meter reading
export function createReadingsRouter(controller) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.post('/', asyncHandler(controller.create));
  return router;
}

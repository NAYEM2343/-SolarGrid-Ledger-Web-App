import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/readings.
//   GET   /            list readings with filters and pagination
//   POST  /            create a meter reading
//   PATCH /:id/verify  operator-only verification of an unverified reading
export function createReadingsRouter(controller, identity = null) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.post('/', asyncHandler(controller.create));
  if (identity?.required) {
    router.patch('/:id/verify', identity.required, asyncHandler(controller.verify));
  } else {
    router.patch('/:id/verify', asyncHandler(controller.verify));
  }
  return router;
}

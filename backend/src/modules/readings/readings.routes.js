import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/readings.
//   GET    /            list readings with filters and pagination
//   POST   /            create a meter reading (identity optional; enforces ownership when present)
//   PATCH  /:id/verify  operator-only verification of an unverified reading
//   DELETE /:id         delete an unverified reading (owner or operator only)
export function createReadingsRouter(controller, identity = null) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  if (identity?.optional) {
    router.post('/', identity.optional, asyncHandler(controller.create));
  } else {
    router.post('/', asyncHandler(controller.create));
  }
  if (identity?.required) {
    router.patch('/:id/verify', identity.required, asyncHandler(controller.verify));
    router.delete('/:id', identity.required, asyncHandler(controller.remove));
  } else {
    router.patch('/:id/verify', asyncHandler(controller.verify));
    router.delete('/:id', asyncHandler(controller.remove));
  }
  return router;
}

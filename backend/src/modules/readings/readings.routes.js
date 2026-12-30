import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/readings.
//   GET    /            list readings with filters and pagination
//   POST   /            create a meter reading (demo identity required; residents scoped to self)
//   PATCH  /:id/verify  operator-only verification of an unverified reading
//   DELETE /:id         delete an unverified reading (owner or operator only)
export function createReadingsRouter(controller, identity = null) {
  const router = Router();
  if (identity?.required) {
    router.get('/', identity.required, asyncHandler(controller.list));
    router.post('/', identity.required, asyncHandler(controller.create));
    router.patch('/:id/verify', identity.required, asyncHandler(controller.verify));
    router.delete('/:id', identity.required, asyncHandler(controller.remove));
  } else {
    router.get('/', asyncHandler(controller.list));
    router.post('/', asyncHandler(controller.create));
    router.patch('/:id/verify', asyncHandler(controller.verify));
    router.delete('/:id', asyncHandler(controller.remove));
  }
  return router;
}

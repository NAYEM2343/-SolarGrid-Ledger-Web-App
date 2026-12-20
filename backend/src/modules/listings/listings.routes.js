import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/listings.
//   GET    /             browse/search/filter/sort listings (identity optional)
//   GET    /:id          listing details (identity optional)
//   POST   /             create a listing (demo identity required)
//   PATCH  /:id          edit an open listing (demo identity required, seller only)
//   PATCH  /:id/cancel   cancel an open listing (demo identity required, seller only)
export function createListingsRouter(controller, identity) {
  const router = Router();
  router.get('/', identity.optional, asyncHandler(controller.list));
  router.get('/:id', identity.optional, asyncHandler(controller.get));
  router.post('/', identity.required, asyncHandler(controller.create));
  router.patch('/:id/cancel', identity.required, asyncHandler(controller.cancel));
  router.patch('/:id', identity.required, asyncHandler(controller.update));
  return router;
}

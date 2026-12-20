import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';

// Mounted at /api/participants.
//   GET /                        list participants (for the demo identity picker)
//   GET /:id/listing-capacity    energy the participant may still offer
export function createParticipantsRouter(controller) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.get('/:id/listing-capacity', asyncHandler(controller.listingCapacity));
  return router;
}

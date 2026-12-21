import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';

// Mounted at /api/participants.
//   GET   /                        list participants (for the demo identity picker)
//   GET   /:id/listing-capacity    energy the participant may still offer
//   PATCH /:id/status              operator-only toggle of participants.is_active (non-operators)
export function createParticipantsRouter(controller, identity = null) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.get('/:id/listing-capacity', asyncHandler(controller.listingCapacity));
  if (identity?.required) {
    router.patch('/:id/status', identity.required, requireRole('operator'), asyncHandler(controller.updateStatus));
  } else {
    router.patch('/:id/status', asyncHandler(controller.updateStatus));
  }
  return router;
}

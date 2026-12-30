import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';

// Mounted at /api/participants.
//   GET   /                        list participants (for the demo identity picker)
//   POST  /                        operator-only creation of a new active resident (prosumer/consumer)
//   GET   /:id/listing-capacity    energy the participant may still offer
//   PATCH /:id/status              operator-only toggle of participants.is_active (non-operators)
export function createParticipantsRouter(controller, identity = null) {
  const router = Router();
  if (identity?.required) {
    router.get('/', identity.required, asyncHandler(controller.list));
    router.get('/:id/listing-capacity', identity.required, asyncHandler(controller.listingCapacity));
    router.post('/', identity.required, requireRole('operator'), asyncHandler(controller.create));
    router.patch('/:id/status', identity.required, requireRole('operator'), asyncHandler(controller.updateStatus));
  } else {
    router.get('/', asyncHandler(controller.list));
    router.get('/:id/listing-capacity', asyncHandler(controller.listingCapacity));
    router.post('/', asyncHandler(controller.create));
    router.patch('/:id/status', asyncHandler(controller.updateStatus));
  }
  return router;
}

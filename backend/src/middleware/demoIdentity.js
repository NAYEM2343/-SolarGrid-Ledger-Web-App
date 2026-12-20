import { DEMO_IDENTITY_HEADER } from '../shared/constants.js';
import { UnauthorizedError } from '../shared/errors.js';
import { asyncHandler } from './asyncHandler.js';

// DEMONSTRATION ONLY. There is no authentication in this phase. The client
// states which participant it is acting as using the X-Demo-Participant-Id
// header. Anyone can send any id, so this is NOT a security boundary: the
// server simply treats the named participant as the actor and then enforces
// ownership and business rules from its own records. Real authentication
// replaces this middleware later; services only ever read `req.actor`.
export function createDemoIdentity(energyRepository) {
  async function resolve(req, { required }) {
    const raw = req.get(DEMO_IDENTITY_HEADER);
    if (raw === undefined) {
      if (required) throw new UnauthorizedError();
      req.actor = null;
      return;
    }
    const id = /^[1-9]\d{0,9}$/.test(raw.trim()) ? Number(raw.trim()) : null;
    const participant = id === null ? null : await energyRepository.getParticipantById(id);
    if (!participant) {
      throw new UnauthorizedError(
        'DEMO_IDENTITY_INVALID',
        'The demo participant in the request does not exist.',
      );
    }
    req.actor = participant;
  }

  return {
    optional: asyncHandler(async (req, res, next) => {
      await resolve(req, { required: false });
      next();
    }),
    required: asyncHandler(async (req, res, next) => {
      await resolve(req, { required: true });
      next();
    }),
  };
}

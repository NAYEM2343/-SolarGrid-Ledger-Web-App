import { verifySessionToken } from '../modules/auth/sessionToken.js';
import { DEMO_IDENTITY_HEADER } from '../shared/constants.js';
import { AppError, UnauthorizedError } from '../shared/errors.js';
import { asyncHandler } from './asyncHandler.js';

/**
 * Identity resolver middleware:
 *   1. Preferred (all environments): `Authorization: Bearer <signed HMAC token>`.
 *      Verifies signature & expiration, reloads participant from the repository,
 *      and rejects suspended accounts (403 ACCOUNT_INACTIVE).
 *   2. `X-Demo-Participant-Id` header fallback: accepted ONLY when `allowDemoHeader`
 *      is true (strictly `NODE_ENV === 'test'`). Ignored/rejected everywhere else so
 *      callers cannot spoof identity or impersonate an operator.
 */
export function createDemoIdentity(
  energyRepository,
  {
    sessionSecret = undefined,
    allowDemoHeader = false,
    clock = () => new Date(),
  } = {},
) {
  function extractBearer(req) {
    const auth = req.get('authorization');
    if (!auth) return null;
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    return match ? match[1].trim() : '';
  }

  async function loadActiveParticipant(id, invalidCode = 'DEMO_IDENTITY_INVALID', invalidMsg = 'The participant in the request does not exist.') {
    const participant = id === null ? null : await energyRepository.getParticipantById(id);
    if (!participant) {
      throw new UnauthorizedError(invalidCode, invalidMsg);
    }
    if (participant.isActive === false || participant.isActive === 0) {
      throw new AppError(
        403,
        'ACCOUNT_INACTIVE',
        'This account has been deactivated by an operator.',
      );
    }
    return participant;
  }

  async function resolve(req, { required }) {
    const bearer = extractBearer(req);
    if (bearer !== null) {
      const check = verifySessionToken(bearer, {
        secret: sessionSecret,
        nowMs: clock().getTime(),
      });
      if (!check.ok) {
        throw new UnauthorizedError(
          check.code,
          check.code === 'TOKEN_EXPIRED'
            ? 'Your session has expired. Please sign in again.'
            : 'Invalid authentication token.',
        );
      }
      req.actor = await loadActiveParticipant(
        Number(check.payload.sub),
        'TOKEN_INVALID',
        'Account for this session token no longer exists.',
      );
      req.authMethod = 'bearer';
      return;
    }

    const rawHeader = req.get(DEMO_IDENTITY_HEADER);
    if (rawHeader !== undefined) {
      if (!allowDemoHeader) {
        if (required) {
          throw new UnauthorizedError(
            'AUTH_TOKEN_REQUIRED',
            'Sign in to receive a session token; X-Demo-Participant-Id is only allowed in test mode.',
          );
        }
        req.actor = null;
        return;
      }
      const id = /^[1-9]\d{0,9}$/.test(rawHeader.trim()) ? Number(rawHeader.trim()) : null;
      req.actor = await loadActiveParticipant(id);
      req.authMethod = 'test-header';
      return;
    }

    if (required) throw new UnauthorizedError('AUTH_TOKEN_REQUIRED', 'Authentication required.');
    req.actor = null;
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

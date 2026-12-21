import { ForbiddenError, UnauthorizedError } from '../shared/errors.js';

/**
 * Role guard middleware. Run after `identity.required`.
 * Keeps `X-Demo-Participant-Id` actor resolution intact while enforcing
 * server-side authorization for normal users vs operators.
 */
export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.actor || !req.actor.role) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(req.actor.role)) {
      return next(
        new ForbiddenError(
          `Role '${req.actor.role}' is not permitted to perform this action.`,
          [{ field: 'role', message: `Required role: ${allowedRoles.join(' or ')}.` }],
        ),
      );
    }
    return next();
  };
}

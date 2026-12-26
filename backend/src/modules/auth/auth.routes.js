import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { AppError, UnauthorizedError, ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { generateAccessCode, verifyAccessCode } from './accessCode.js';

const formatAccount = (p) => ({
  id: p.id,
  fullName: p.name ?? p.fullName ?? null,
  email: p.email ?? null,
  role: p.role,
  zoneId: p.zoneId,
  walletBalance: p.walletBalance !== undefined ? Number(p.walletBalance) : 0,
  isActive: p.isActive !== undefined ? Boolean(p.isActive) : true,
  accessCode: generateAccessCode(p),
});

/**
 * Mounted at /api/auth.
 *   GET  /accounts   demo participants grouped into { users, admins } (includes deterministic demo accessCode)
 *   POST /login      portal sign-in by ({ email } or { participantId }) + required { accessCode }
 */
export function createAuthRouter({ energyRepository }) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: energyRepository.dataSource,
    isDemoData: energyRepository.isDemoData,
  });

  router.get(
    '/accounts',
    asyncHandler(async (_req, res) => {
      const participants = await energyRepository.listParticipants();
      const sorted = [...participants].sort((a, b) => a.id - b.id).map(formatAccount);
      const admins = sorted.filter((p) => p.role === 'operator');
      const users = sorted.filter((p) => p.role !== 'operator');
      sendSuccess(res, {
        data: { users, admins },
        meta: { total: sorted.length, ...sourceMeta() },
      });
    }),
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }

      const hasEmail = body.email !== undefined && body.email !== null && String(body.email).trim() !== '';
      const hasId = body.participantId !== undefined && body.participantId !== null && String(body.participantId).trim() !== '';
      const rawCode = body.accessCode !== undefined && body.accessCode !== null ? String(body.accessCode).trim() : '';

      const errors = [];
      if (!hasEmail && !hasId) {
        errors.push({ field: 'email', message: 'Provide either an email / Gmail address or a User ID to sign in.' });
      }
      if (!rawCode) {
        errors.push({ field: 'accessCode', message: 'Enter your unique access code.' });
      }
      if (!hasEmail && hasId) {
        const rawId = String(body.participantId).trim();
        if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(Number(rawId))) {
          errors.push({ field: 'participantId', message: 'User ID must be a positive whole number.' });
        }
      }
      if (errors.length > 0) throw new ValidationError(errors);

      let participant = null;
      if (hasEmail) {
        const email = String(body.email).trim().toLowerCase();
        participant = await energyRepository.getParticipantByEmail(email);
      } else {
        participant = await energyRepository.getParticipantById(Number(String(body.participantId).trim()));
      }

      if (!participant) {
        throw new UnauthorizedError('INVALID_CREDENTIALS', 'No account matched the supplied credentials.');
      }

      if (participant.isActive === false || participant.isActive === 0) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated by an operator.');
      }

      if (!verifyAccessCode(participant, rawCode)) {
        throw new UnauthorizedError('INVALID_ACCESS_CODE', 'The access code does not match this account.');
      }

      const portal = participant.role === 'operator' ? 'admin' : 'user';
      sendSuccess(res, {
        data: {
          participant: formatAccount(participant),
          portal,
        },
        meta: sourceMeta(),
      });
    }),
  );

  return router;
}

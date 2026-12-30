import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { AppError, ForbiddenError, UnauthorizedError, ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { generateAccessCode, verifyAccessCode } from './accessCode.js';
import { issueSessionToken } from './sessionToken.js';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

const publicAccount = (p) => ({
  id: p.id,
  fullName: p.name ?? p.fullName ?? null,
  name: p.name ?? p.fullName ?? null,
  email: p.email ?? null,
  role: p.role,
  zoneId: p.zoneId,
  walletBalance: p.walletBalance !== undefined ? Number(p.walletBalance) : 0,
  isActive: p.isActive !== undefined ? Boolean(p.isActive) : true,
});

const demoAccount = (p, includeAccessCode) => ({
  ...publicAccount(p),
  ...(includeAccessCode ? { accessCode: generateAccessCode(p) } : {}),
});

/**
 * Mounted at /api/auth.
 *   GET  /accounts   classroom demo list (ONLY when DEMO_MODE=true; 403 otherwise)
 *   GET  /me         authenticated participant profile from signed session token
 *   POST /login      verifies identifier + accessCode; returns signed expiring HMAC token (never returns accessCode)
 */
export function createAuthRouter({
  energyRepository,
  identity = null,
  demoMode = false,
  sessionSecret = undefined,
  clock = () => new Date(),
  maxFailedAttempts = MAX_FAILED_ATTEMPTS,
  rateWindowMs = RATE_WINDOW_MS,
}) {
  const router = Router();
  const failedAttempts = new Map();

  const sourceMeta = () => ({
    dataSource: energyRepository.dataSource,
    isDemoData: energyRepository.isDemoData,
    demoMode: Boolean(demoMode),
  });

  function rateKey(req, identifier) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    return `${ip}::${String(identifier || '').trim().toLowerCase()}`;
  }

  function checkRateLimit(key) {
    const now = clock().getTime();
    const rec = failedAttempts.get(key);
    if (!rec) return;
    if (now - rec.windowStart > rateWindowMs) {
      failedAttempts.delete(key);
      return;
    }
    if (rec.count >= maxFailedAttempts) {
      throw new AppError(
        429,
        'TOO_MANY_ATTEMPTS',
        'Too many failed sign-in attempts. Please try again in 15 minutes.',
      );
    }
  }

  function recordFailure(key) {
    const now = clock().getTime();
    const rec = failedAttempts.get(key);
    if (!rec || now - rec.windowStart > rateWindowMs) {
      failedAttempts.set(key, { count: 1, windowStart: now });
      return;
    }
    rec.count += 1;
  }

  router.get(
    '/accounts',
    asyncHandler(async (_req, res) => {
      if (!demoMode) {
        throw new ForbiddenError('Demo account directory is disabled when DEMO_MODE is off.');
      }
      const participants = await energyRepository.listParticipants();
      const sorted = [...participants]
        .sort((a, b) => a.id - b.id)
        .map((p) => demoAccount(p, true));
      const admins = sorted.filter((p) => p.role === 'operator');
      const users = sorted.filter((p) => p.role !== 'operator');
      sendSuccess(res, {
        data: { users, admins, demoMode: true },
        meta: { total: sorted.length, ...sourceMeta() },
      });
    }),
  );

  if (identity) {
    router.get(
      '/me',
      identity.required,
      asyncHandler(async (req, res) => {
        const portal = req.actor.role === 'operator' ? 'admin' : 'user';
        sendSuccess(res, {
          data: {
            participant: publicAccount(req.actor),
            portal,
          },
          meta: sourceMeta(),
        });
      }),
    );
  }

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

      const identifier = hasEmail ? String(body.email).trim().toLowerCase() : String(body.participantId).trim();
      const key = rateKey(req, identifier);
      checkRateLimit(key);

      let participant = null;
      if (hasEmail) {
        participant = await energyRepository.getParticipantByEmail(identifier);
      } else {
        participant = await energyRepository.getParticipantById(Number(identifier));
      }

      if (!participant || !verifyAccessCode(participant, rawCode)) {
        recordFailure(key);
        throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid credentials or access code.');
      }

      if (participant.isActive === false || participant.isActive === 0) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated by an operator.');
      }

      failedAttempts.delete(key);

      const { token, expiresAt } = issueSessionToken(participant, {
        secret: sessionSecret,
        nowMs: clock().getTime(),
      });
      const portal = participant.role === 'operator' ? 'admin' : 'user';
      sendSuccess(res, {
        data: {
          token,
          expiresAt,
          participant: publicAccount(participant),
          portal,
        },
        meta: sourceMeta(),
      });
    }),
  );

  return router;
}

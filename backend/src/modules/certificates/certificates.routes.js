import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import { fromMilliKwh, toMilliKwh } from '../../shared/energy.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { isRealDate, optionalPositiveInt } from '../../shared/validation.js';

function normalizePeriodBound(raw, isEnd) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (!isRealDate(trimmed)) return null;
    return isEnd ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

// Mounted at /api/certificates.
export function createCertificatesRouter({
  operationsRepository,
  energyRepository,
  identity,
  clock = () => new Date(),
}) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: operationsRepository.dataSource,
    isDemoData: operationsRepository.isDemoData,
  });

  // Zone-level grouped certificate totals with HAVING-style threshold filter.
  router.get(
    '/summary',
    identity.required,
    asyncHandler(async (req, res) => {
      let minOffsetKg = 0;
      if (req.query.minOffsetKg !== undefined && req.query.minOffsetKg !== '') {
        const parsed = Number(req.query.minOffsetKg);
        if (!Number.isFinite(parsed) || parsed < 0) {
          throw new ValidationError([{ field: 'minOffsetKg', message: 'Must be a non-negative number.' }]);
        }
        minOffsetKg = parsed;
      }

      const rows = await operationsRepository.summarizeCertificatesByZone({ minOffsetKg });
      sendSuccess(res, {
        data: rows,
        meta: { count: rows.length, minOffsetKg, unit: 'kg CO2', ...sourceMeta() },
      });
    }),
  );

  router.get(
    '/',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const zoneId = optionalPositiveInt(req.query, 'zoneId', errors);
      const requestedPid = optionalPositiveInt(req.query, 'participantId', errors);
      if (errors.length > 0) throw new ValidationError(errors);

      const actor = req.actor;
      let participantId = requestedPid;
      if (actor.role !== 'operator') {
        if (requestedPid !== undefined && Number(requestedPid) !== Number(actor.id)) {
          throw new ForbiddenError('Residents can only view their own carbon certificates.');
        }
        participantId = Number(actor.id);
      }

      const items = await operationsRepository.listCertificates({ zoneId, participantId });
      sendSuccess(res, { data: items, meta: { count: items.length, ...sourceMeta() } });
    }),
  );

  router.post(
    '/issue',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }

      const participantId = Number(req.body.participantId);
      const periodStart = normalizePeriodBound(req.body.periodStart, false);
      const periodEnd = normalizePeriodBound(req.body.periodEnd, true);

      const errors = [];
      if (!Number.isSafeInteger(participantId) || participantId < 1) {
        errors.push({ field: 'participantId', message: 'Must be a positive integer.' });
      }
      if (!periodStart) errors.push({ field: 'periodStart', message: 'Must be a valid UTC date or ISO timestamp.' });
      if (!periodEnd) errors.push({ field: 'periodEnd', message: 'Must be a valid UTC date or ISO timestamp.' });
      if (periodStart && periodEnd && Date.parse(periodEnd) < Date.parse(periodStart)) {
        errors.push({ field: 'periodEnd', message: 'periodEnd must not precede periodStart.' });
      }
      // A certificate vouches for generation that has happened, so the period cannot run past today (UTC).
      if (periodEnd && periodEnd.slice(0, 10) > clock().toISOString().slice(0, 10)) {
        errors.push({ field: 'periodEnd', message: 'periodEnd cannot be in the future.' });
      }
      if (errors.length > 0) throw new ValidationError(errors);

      const participant = await energyRepository.getParticipantById(participantId);
      if (!participant) throw new NotFoundError(`Participant ${participantId} was not found.`);
      if (participant.role !== 'prosumer') {
        throw new AppError(409, 'NO_VERIFIED_GENERATION', 'Only prosumers generate solar energy eligible for carbon certificates.');
      }

      const tariff = await operationsRepository.getActiveTariffByZone(participant.zoneId);
      if (!tariff) {
        throw new NotFoundError(`No active tariff plan found for zone ${participant.zoneId}.`);
      }

      if (await operationsRepository.hasCertificateForPeriod(participantId, periodStart, periodEnd)) {
        throw new AppError(
          409,
          'CERTIFICATE_ALREADY_ISSUED',
          'A carbon certificate already covers all or part of this period for this participant.',
        );
      }

      const range = { from: new Date(periodStart), endExclusive: new Date(Date.parse(periodEnd) + 1) };
      const { items } = await energyRepository.findReadings({
        participantId,
        status: 'verified',
        range,
        page: 1,
        limit: 100_000,
      });
      let genMilli = 0;
      for (const r of items) genMilli += toMilliKwh(r.generatedKwh);
      const verifiedGeneratedKwh = fromMilliKwh(genMilli);

      if (verifiedGeneratedKwh <= 0) {
        throw new AppError(
          409,
          'NO_VERIFIED_GENERATION',
          'No verified solar generation was found for this participant in the selected UTC period.',
        );
      }

      const issued = await operationsRepository.insertCertificate({
        participantId,
        zoneId: participant.zoneId,
        tariffPlanId: tariff.id,
        periodStart,
        periodEnd,
        verifiedGeneratedKwh,
        co2FactorKgPerKwh: tariff.co2FactorKgPerKwh,
        issuedBy: req.actor.id,
        issuedAt: clock().toISOString(),
      });

      sendSuccess(res, { data: issued, meta: sourceMeta() }, 201);
    }),
  );

  return router;
}

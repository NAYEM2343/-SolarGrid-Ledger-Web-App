import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import { AppError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { hasAtMostThreeDecimals } from '../../shared/energy.js';
import { hasAtMostTwoDecimals } from '../../shared/money.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { optionalPositiveInt, parseIdParam } from '../../shared/validation.js';

// Mounted at /api/tariffs.
export function createTariffsRouter({ operationsRepository, identity, tariffLimits = null }) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: operationsRepository.dataSource,
    isDemoData: operationsRepository.isDemoData,
  });

  router.get(
    '/',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const zoneId = optionalPositiveInt(req.query, 'zoneId', errors);
      if (errors.length > 0) throw new ValidationError(errors);
      const activeOnly = req.query.activeOnly === 'true' || req.query.activeOnly === '1';

      const items = await operationsRepository.listTariffs({ zoneId, activeOnly });
      sendSuccess(res, { data: items, meta: { count: items.length, ...sourceMeta() } });
    }),
  );

  router.patch(
    '/:id',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }

      const existing = await operationsRepository.getTariffById(id);
      if (!existing) throw new NotFoundError(`Tariff plan ${id} was not found.`);

      const allowed = ['planName', 'minPricePerKwh', 'maxPricePerKwh', 'utilityFeedInRate', 'co2FactorKgPerKwh', 'isActive'];
      const errors = [];
      for (const key of Object.keys(req.body)) {
        if (!allowed.includes(key)) {
          errors.push({ field: key, message: `Unknown field. Allowed: ${allowed.join(', ')}.` });
        }
      }

      const patch = {};
      if (req.body.planName !== undefined) {
        const name = String(req.body.planName ?? '').trim();
        if (!name || name.length > 100) {
          errors.push({ field: 'planName', message: 'Must be a non-empty string up to 100 characters.' });
        } else {
          patch.planName = name;
        }
      }

      const nextMin = req.body.minPricePerKwh !== undefined ? Number(req.body.minPricePerKwh) : existing.minPricePerKwh;
      const nextMax = req.body.maxPricePerKwh !== undefined ? Number(req.body.maxPricePerKwh) : existing.maxPricePerKwh;

      if (req.body.minPricePerKwh !== undefined) {
        if (typeof req.body.minPricePerKwh !== 'number' || !Number.isFinite(nextMin) || nextMin < 0.01 || nextMin > 1000 || !hasAtMostTwoDecimals(nextMin)) {
          errors.push({ field: 'minPricePerKwh', message: 'Must be a number between 0.01 and 1000 (max 2 decimals).' });
        } else {
          patch.minPricePerKwh = nextMin;
        }
      }
      if (req.body.maxPricePerKwh !== undefined) {
        if (typeof req.body.maxPricePerKwh !== 'number' || !Number.isFinite(nextMax) || nextMax < 0.01 || nextMax > 1000 || !hasAtMostTwoDecimals(nextMax)) {
          errors.push({ field: 'maxPricePerKwh', message: 'Must be a number between 0.01 and 1000 (max 2 decimals).' });
        } else {
          patch.maxPricePerKwh = nextMax;
        }
      }
      if (Number.isFinite(nextMin) && Number.isFinite(nextMax) && nextMin >= nextMax) {
        errors.push({ field: 'minPricePerKwh', message: 'minPricePerKwh must be strictly less than maxPricePerKwh.' });
      }

      if (req.body.utilityFeedInRate !== undefined) {
        const rate = req.body.utilityFeedInRate;
        if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 1000 || !hasAtMostTwoDecimals(rate)) {
          errors.push({ field: 'utilityFeedInRate', message: 'Must be a non-negative number up to 1000 (max 2 decimals).' });
        } else {
          patch.utilityFeedInRate = rate;
        }
      }

      if (req.body.co2FactorKgPerKwh !== undefined) {
        const factor = req.body.co2FactorKgPerKwh;
        if (typeof factor !== 'number' || !Number.isFinite(factor) || factor < 0.001 || factor > 5.0 || !hasAtMostThreeDecimals(factor)) {
          errors.push({ field: 'co2FactorKgPerKwh', message: 'Must be between 0.001 and 5.000 (max 3 decimals).' });
        } else {
          patch.co2FactorKgPerKwh = factor;
        }
      }

      if (req.body.isActive !== undefined) {
        if (typeof req.body.isActive !== 'boolean') {
          errors.push({ field: 'isActive', message: 'Must be a boolean.' });
        } else {
          patch.isActive = req.body.isActive;
        }
      }

      if (errors.length > 0) throw new ValidationError(errors);
      if (Object.keys(patch).length === 0) {
        throw new ValidationError([{ field: 'body', message: 'Provide at least one field to update.' }]);
      }

      if (patch.isActive === false && existing.isActive) {
        const zoneActive = await operationsRepository.listTariffs({
          zoneId: existing.zoneId,
          activeOnly: true,
        });
        if (zoneActive.length <= 1) {
          throw new AppError(
            409,
            'LAST_ACTIVE_TARIFF',
            'Cannot deactivate the only active tariff plan for this microgrid zone.',
          );
        }
      }

      if (tariffLimits) {
        if (patch.minPricePerKwh !== undefined && patch.minPricePerKwh < 0.01) {
          throw new ValidationError([{ field: 'minPricePerKwh', message: 'Must be at least 0.01.' }]);
        }
      }

      const updated = await operationsRepository.updateTariff(id, patch);
      sendSuccess(res, { data: updated, meta: sourceMeta() });
    }),
  );

  return router;
}

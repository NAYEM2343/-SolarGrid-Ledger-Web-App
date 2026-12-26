import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { optionalEnum, optionalPositiveInt, parseIdParam } from '../../shared/validation.js';

export const MAINTENANCE_EVENT_TYPES = Object.freeze([
  'OUTAGE',
  'DEGRADATION',
  'INSPECTION',
  'METER_FAULT',
  'RESTORED',
]);
export const MAINTENANCE_SEVERITIES = Object.freeze(['low', 'medium', 'high']);

// Mounted at /api/maintenance.
export function createMaintenanceRouter({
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

  router.get(
    '/',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const zoneId = optionalPositiveInt(req.query, 'zoneId', errors);
      const meterId = optionalPositiveInt(req.query, 'meterId', errors);
      const eventType = optionalEnum(req.query, 'eventType', MAINTENANCE_EVENT_TYPES, errors);
      if (errors.length > 0) throw new ValidationError(errors);
      const openOnly = req.query.openOnly === 'true' || req.query.openOnly === '1';

      const items = await operationsRepository.listMaintenanceLogs({
        zoneId,
        meterId,
        eventType,
        openOnly,
      });

      sendSuccess(res, { data: items, meta: { count: items.length, ...sourceMeta() } });
    }),
  );

  router.post(
    '/',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }
      const errors = [];
      const zoneId = Number(req.body.zoneId);
      if (!Number.isSafeInteger(zoneId) || zoneId < 1) {
        errors.push({ field: 'zoneId', message: 'Must be a valid positive integer.' });
      }
      let meterId = null;
      if (req.body.meterId !== undefined && req.body.meterId !== null && req.body.meterId !== '') {
        meterId = Number(req.body.meterId);
        if (!Number.isSafeInteger(meterId) || meterId < 1) {
          errors.push({ field: 'meterId', message: 'Must be a valid positive integer or null.' });
        }
      }
      const eventType = req.body.eventType;
      if (!MAINTENANCE_EVENT_TYPES.includes(eventType)) {
        errors.push({ field: 'eventType', message: `Must be one of: ${MAINTENANCE_EVENT_TYPES.join(', ')}.` });
      }
      const severity = req.body.severity;
      if (!MAINTENANCE_SEVERITIES.includes(severity)) {
        errors.push({ field: 'severity', message: `Must be one of: ${MAINTENANCE_SEVERITIES.join(', ')}.` });
      }
      const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
      if (!notes || notes.length > 255) {
        errors.push({ field: 'notes', message: 'Required non-empty string (up to 255 characters).' });
      }
      if (errors.length > 0) throw new ValidationError(errors);

      const zone = await energyRepository.getZoneById(zoneId);
      if (!zone) throw new NotFoundError(`Zone ${zoneId} was not found.`);
      if (meterId !== null) {
        const meter = await operationsRepository.getMeterById(meterId);
        if (!meter) throw new NotFoundError(`Smart meter ${meterId} was not found.`);
      }

      const created = await operationsRepository.createMaintenanceLog({
        zoneId,
        meterId,
        loggedBy: req.actor.id,
        eventType,
        severity,
        notes,
        startedAt: clock().toISOString(),
      });

      sendSuccess(res, { data: created, meta: sourceMeta() }, 201);
    }),
  );

  router.patch(
    '/:id/resolve',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);

      const existing = await operationsRepository.getMaintenanceLogById(id);
      if (!existing) throw new NotFoundError(`Maintenance log ${id} was not found.`);
      if (existing.resolvedAt !== null) {
        throw new ConflictError('This maintenance log is already resolved.');
      }

      const updated = await operationsRepository.resolveMaintenanceLog(id, clock().toISOString());
      sendSuccess(res, { data: updated, meta: sourceMeta() });
    }),
  );

  return router;
}

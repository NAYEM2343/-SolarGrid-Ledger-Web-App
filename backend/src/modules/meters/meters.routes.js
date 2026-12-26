import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { optionalEnum, optionalPositiveInt, parseIdParam } from '../../shared/validation.js';

export const METER_STATUSES = Object.freeze(['active', 'maintenance', 'faulty']);

// Mounted at /api/meters.
export function createMetersRouter({
  operationsRepository,
  identity,
  clock = () => new Date(),
}) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: operationsRepository.dataSource,
    isDemoData: operationsRepository.isDemoData,
  });

  // Distinct inverter models — models live SQL: SELECT DISTINCT inverter_model FROM smart_meters.
  router.get(
    '/models',
    identity.required,
    asyncHandler(async (_req, res) => {
      const models = await operationsRepository.listDistinctInverterModels();
      sendSuccess(res, { data: models, meta: { count: models.length, ...sourceMeta() } });
    }),
  );

  router.get(
    '/',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const zoneId = optionalPositiveInt(req.query, 'zoneId', errors);
      const participantId = optionalPositiveInt(req.query, 'participantId', errors);
      const status = optionalEnum(req.query, 'status', METER_STATUSES, errors);
      const inverterModel =
        typeof req.query.inverterModel === 'string' && req.query.inverterModel.trim()
          ? req.query.inverterModel.trim()
          : undefined;
      if (errors.length > 0) throw new ValidationError(errors);

      const actor = req.actor;
      let effectiveZoneId = zoneId;
      let effectiveParticipantId = participantId;

      if (actor.role !== 'operator') {
        if (participantId !== undefined && Number(participantId) !== Number(actor.id)) {
          throw new ForbiddenError('Residents can only query their own smart meter by participantId.');
        }
        if (zoneId !== undefined) {
          if (Number(zoneId) !== Number(actor.zoneId)) {
            throw new ForbiddenError('Residents can only view smart meters within their own zone.');
          }
          effectiveZoneId = Number(actor.zoneId);
        } else {
          effectiveParticipantId = Number(actor.id);
        }
      }

      const items = await operationsRepository.listMeters({
        zoneId: effectiveZoneId,
        participantId: effectiveParticipantId,
        status,
        inverterModel,
      });

      sendSuccess(res, { data: items, meta: { count: items.length, ...sourceMeta() } });
    }),
  );

  router.patch(
    '/:id/status',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }
      const meterStatus = req.body.meterStatus;
      if (typeof meterStatus !== 'string' || !METER_STATUSES.includes(meterStatus)) {
        throw new ValidationError([
          { field: 'meterStatus', message: `Must be one of: ${METER_STATUSES.join(', ')}.` },
        ]);
      }

      const existing = await operationsRepository.getMeterById(id);
      if (!existing) throw new NotFoundError(`Smart meter ${id} was not found.`);

      const updated = await operationsRepository.updateMeterStatus(id, meterStatus);

      // Automatically record an operational maintenance log entry when meter status changes.
      if (existing.meterStatus !== meterStatus) {
        const eventType = meterStatus === 'active' ? 'RESTORED' : 'METER_FAULT';
        const severity = meterStatus === 'faulty' ? 'high' : meterStatus === 'maintenance' ? 'medium' : 'low';
        const notes =
          typeof req.body.notes === 'string' && req.body.notes.trim()
            ? req.body.notes.trim().slice(0, 255)
            : `Smart meter ${updated.serialNumber} (${updated.participantName}) status changed: ${existing.meterStatus} -> ${meterStatus}.`;

        await operationsRepository.createMaintenanceLog({
          zoneId: updated.zoneId,
          meterId: updated.id,
          loggedBy: req.actor.id,
          eventType,
          severity,
          notes,
          startedAt: clock().toISOString(),
        });
      }

      if (!updated) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Failed to update meter status.');
      }

      sendSuccess(res, { data: updated, meta: sourceMeta() });
    }),
  );

  return router;
}

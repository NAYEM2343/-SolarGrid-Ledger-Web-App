import { KWH_UNIT } from '../../shared/constants.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../shared/errors.js';
import { toUtcRange } from '../../shared/validation.js';

export function createReadingsService(repository, { operationsRepository = null } = {}) {
  const sourceMeta = () => ({
    dataSource: repository.dataSource,
    isDemoData: repository.isDemoData,
  });

  return {
    async listReadings(filters) {
      if (filters.zoneId !== undefined && !(await repository.getZoneById(filters.zoneId))) {
        throw new NotFoundError(`Zone ${filters.zoneId} was not found.`);
      }
      if (
        filters.participantId !== undefined &&
        !(await repository.getParticipantById(filters.participantId))
      ) {
        throw new NotFoundError(`Participant ${filters.participantId} was not found.`);
      }

      const { items, total } = await repository.findReadings({
        zoneId: filters.zoneId,
        participantId: filters.participantId,
        range: toUtcRange(filters),
        status: filters.status,
        page: filters.page,
        limit: filters.limit,
      });

      return {
        data: items,
        meta: {
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.ceil(total / filters.limit),
          unit: KWH_UNIT,
          filters: {
            zoneId: filters.zoneId ?? null,
            participantId: filters.participantId ?? null,
            from: filters.from ?? null,
            to: filters.to ?? null,
            status: filters.status ?? null,
          },
          ...sourceMeta(),
        },
      };
    },

    // Zone and verification status are derived on the server: the zone comes
    // from the participant's record, and every new reading starts unverified.
    // Defense in depth: require an active actor; residents (prosumer/consumer)
    // may only log readings for themselves; operators may log for any active
    // non-operator.
    async createReading(input, actor = null) {
      if (!actor) {
        throw new UnauthorizedError();
      }
      if (actor.isActive === false || actor.isActive === 0) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated by an operator.');
      }
      if (actor.role === 'prosumer' || actor.role === 'consumer') {
        if (Number(input.participantId) !== Number(actor.id)) {
          throw new AppError(
            403,
            'OWNERSHIP_REQUIRED',
            'Normal users can only log meter readings for their own account.',
          );
        }
      }

      const participantId =
        actor.role === 'prosumer' || actor.role === 'consumer'
          ? Number(actor.id)
          : input.participantId;

      const participant = await repository.getParticipantById(participantId);
      if (!participant) {
        throw new ValidationError([
          { field: 'participantId', message: 'No participant exists with this ID.' },
        ]);
      }

      if (participant.isActive === false || participant.isActive === 0) {
        throw new AppError(
          403,
          'ACCOUNT_INACTIVE',
          'Cannot submit meter readings for a deactivated account.',
        );
      }

      if (actor.role === 'operator' && participant.role === 'operator') {
        throw new AppError(
          403,
          'OPERATOR_NO_METER',
          'Operators do not own meters; select a prosumer or consumer participant.',
        );
      }

      if (await repository.readingExists(participantId, input.recordedAt)) {
        throw new ConflictError(
          'A reading for this participant at this time already exists.',
          [{ field: 'recordedAt', message: 'Duplicate reading time for this participant.' }],
        );
      }

      let meterId;
      if (operationsRepository) {
        const meter = await operationsRepository.getMeterByParticipantId(participantId);
        if (meter) meterId = meter.id;
      }

      const reading = await repository.createReading({
        ...input,
        participantId,
        ...(meterId !== undefined ? { meterId } : {}),
        verificationStatus: 'unverified',
      });

      return { data: reading, meta: { unit: KWH_UNIT, ...sourceMeta() } };
    },

    // Operator-only verification of an unverified meter reading.
    async verifyReading(id, actor, now = new Date()) {
      if (!actor || actor.role !== 'operator') {
        throw new AppError(403, 'OPERATOR_ONLY', 'Only an active grid operator can verify meter readings.');
      }

      const existing = await repository.getReadingById(id);
      if (!existing) {
        throw new NotFoundError(`Reading ${id} was not found.`);
      }
      if (existing.verificationStatus === 'verified') {
        throw new AppError(409, 'ALREADY_VERIFIED', 'This meter reading is already verified.');
      }

      const updated = await repository.verifyReading(id, {
        verifiedBy: actor.id,
        verifiedAt: now.toISOString(),
      });

      return { data: updated, meta: { unit: KWH_UNIT, ...sourceMeta() } };
    },

    // Delete an unverified reading (owner or active grid operator only).
    async deleteReading(id, actor) {
      if (!actor) {
        throw new UnauthorizedError();
      }

      const existing = await repository.getReadingById(id);
      if (!existing) {
        throw new NotFoundError(`Reading ${id} was not found.`);
      }

      const isOwner = Number(existing.participantId) === Number(actor.id);
      const isOperator = actor.role === 'operator';
      if (!isOwner && !isOperator) {
        throw new ForbiddenError('Only the reading owner or a grid operator can delete this meter reading.');
      }

      if (existing.verificationStatus === 'verified') {
        throw new AppError(
          409,
          'CANNOT_DELETE_VERIFIED_READING',
          'Verified meter readings cannot be deleted.',
        );
      }

      const deleted = await repository.deleteReading(id);
      if (!deleted) {
        const latest = await repository.getReadingById(id);
        if (!latest) {
          throw new NotFoundError(`Reading ${id} was not found.`);
        }
        throw new AppError(
          409,
          'CANNOT_DELETE_VERIFIED_READING',
          'Verified meter readings cannot be deleted.',
        );
      }

      return { data: { id, deleted: true }, meta: { ...sourceMeta() } };
    },
  };
}

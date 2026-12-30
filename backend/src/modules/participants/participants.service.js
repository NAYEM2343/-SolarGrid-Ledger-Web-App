import { LISTING_SELLER_ROLES } from '../../shared/constants.js';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { generateAccessCode } from '../auth/accessCode.js';

export function createParticipantsService({
  energyRepository,
  marketplaceRepository,
  clock = () => new Date(),
}) {
  const sourceMeta = () => ({
    dataSource: energyRepository.dataSource,
    isDemoData: energyRepository.isDemoData,
  });

  return {
    async list(filters, actor = null) {
      if (filters.zoneId !== undefined && !(await energyRepository.getZoneById(filters.zoneId))) {
        throw new NotFoundError(`Zone ${filters.zoneId} was not found.`);
      }
      const [participants, zones] = await Promise.all([
        energyRepository.listParticipants(filters),
        energyRepository.listZones(),
      ]);
      const zoneName = new Map(zones.map((zone) => [zone.id, zone.name]));
      const canSeeAllBalances = !actor || actor.role === 'operator';
      const start = (filters.page - 1) * filters.limit;
      const data = participants.slice(start, start + filters.limit).map((participant) => {
        const showBalance = canSeeAllBalances || Number(participant.id) === Number(actor?.id);
        return {
          id: participant.id,
          name: participant.name,
          role: participant.role,
          zone: { id: participant.zoneId, name: zoneName.get(participant.zoneId) },
          ...(showBalance && participant.walletBalance !== undefined
            ? { walletBalance: Number(participant.walletBalance) }
            : {}),
          ...(showBalance && participant.openingBalance !== undefined
            ? { openingBalance: Number(participant.openingBalance) }
            : {}),
          ...(participant.isActive !== undefined ? { isActive: Boolean(participant.isActive) } : {}),
        };
      });
      return {
        data,
        meta: {
          page: filters.page,
          limit: filters.limit,
          total: participants.length,
          totalPages: Math.ceil(participants.length / filters.limit),
          filters: {
            role: filters.role ?? null,
            zoneId: filters.zoneId ?? null,
            q: filters.q ?? null,
          },
          ...sourceMeta(),
        },
      };
    },

    // How much energy a participant may still offer: verified surplus minus
    // energy already committed to listings. Computed on the server.
    async getListingCapacity(id, actor = null) {
      if (actor && actor.role !== 'operator' && Number(actor.id) !== Number(id)) {
        throw new ForbiddenError('Residents can only inspect their own listing capacity.');
      }
      const participant = await energyRepository.getParticipantById(id);
      if (!participant) throw new NotFoundError(`Participant ${id} was not found.`);
      const capacity = await marketplaceRepository.getListingCapacity(id, { now: clock() });
      const isSeller = LISTING_SELLER_ROLES.includes(participant.role);
      return {
        data: {
          participantId: id,
          role: participant.role,
          ...capacity,
          canCreateListing: isSeller && capacity.availableKwh > 0,
        },
        meta: { unit: 'kWh', ...sourceMeta() },
      };
    },

    async createParticipant(input) {
      const zone = await energyRepository.getZoneById(input.zoneId);
      if (!zone) {
        throw new NotFoundError(`Zone ${input.zoneId} was not found.`, [
          { field: 'zoneId', message: `Zone ${input.zoneId} was not found.` },
        ]);
      }

      const existing = await energyRepository.getParticipantByEmail(input.email);
      if (existing) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'A participant with this email already exists.',
          [{ field: 'email', message: 'An account with this email already exists.' }],
        );
      }

      const created = await energyRepository.createParticipant({
        name: input.name,
        email: input.email,
        role: input.role,
        zoneId: input.zoneId,
        createdAt: clock().toISOString(),
      });

      return {
        data: {
          id: created.id,
          name: created.name,
          email: created.email ?? input.email,
          role: created.role,
          zoneId: created.zoneId,
          zone: { id: zone.id, name: zone.name },
          openingBalance: Number(created.openingBalance ?? 0),
          walletBalance: Number(created.walletBalance ?? 0),
          isActive: Boolean(created.isActive),
          accessCode: generateAccessCode({ id: created.id, email: created.email ?? input.email }),
          createdAt: created.createdAt ?? null,
        },
        meta: sourceMeta(),
      };
    },

    async updateParticipantStatus(id, isActive, actor = null) {
      const target = await energyRepository.getParticipantById(id);
      if (!target) throw new NotFoundError(`Participant ${id} was not found.`);

      if (actor && Number(actor.id) === Number(id) && !isActive) {
        throw new ValidationError([
          { field: 'isActive', message: 'Operators cannot deactivate their own account.' },
        ]);
      }

      if (target.role === 'operator' && !isActive) {
        throw new ValidationError([
          { field: 'role', message: 'Only non-operator participants can be deactivated.' },
        ]);
      }

      const updated = await energyRepository.updateParticipantStatus(id, isActive);
      return {
        data: {
          id: updated.id,
          name: updated.name,
          email: updated.email ?? null,
          role: updated.role,
          zoneId: updated.zoneId,
          isActive: Boolean(updated.isActive),
        },
        meta: sourceMeta(),
      };
    },
  };
}

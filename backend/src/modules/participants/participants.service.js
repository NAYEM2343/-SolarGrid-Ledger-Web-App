import { LISTING_SELLER_ROLES } from '../../shared/constants.js';
import { NotFoundError } from '../../shared/errors.js';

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
    async list(filters) {
      if (filters.zoneId !== undefined && !(await energyRepository.getZoneById(filters.zoneId))) {
        throw new NotFoundError(`Zone ${filters.zoneId} was not found.`);
      }
      const [participants, zones] = await Promise.all([
        energyRepository.listParticipants(filters),
        energyRepository.listZones(),
      ]);
      const zoneName = new Map(zones.map((zone) => [zone.id, zone.name]));
      const start = (filters.page - 1) * filters.limit;
      const data = participants.slice(start, start + filters.limit).map((participant) => ({
        id: participant.id,
        name: participant.name,
        role: participant.role,
        zone: { id: participant.zoneId, name: zoneName.get(participant.zoneId) },
        ...(participant.walletBalance !== undefined
          ? { walletBalance: Number(participant.walletBalance) }
          : {}),
        ...(participant.openingBalance !== undefined
          ? { openingBalance: Number(participant.openingBalance) }
          : {}),
        ...(participant.isActive !== undefined ? { isActive: Boolean(participant.isActive) } : {}),
      }));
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
    async getListingCapacity(id) {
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
  };
}

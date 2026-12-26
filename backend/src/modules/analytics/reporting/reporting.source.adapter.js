/**
 * Adapts the project's existing mock/MySQL repositories to the reporting source interface.
 * Maps repository field names to the normalized reporting shapes and strips all participant PII.
 */
export function createReportingSourceFromRepositories({
  energyRepository,
  marketplaceRepository,
  tradeStore,
  tradeService,
  clock = () => new Date(),
}) {
  return {
    isDemo: energyRepository?.isDemoData !== false,

    async getZones() {
      const zones = await energyRepository.listZones();
      return zones.map((z) => ({ id: z.id, name: z.name }));
    },

    async getParticipants() {
      const participants = await energyRepository.listParticipants();
      return participants.map((p) => ({ id: p.id }));
    },

    async getReadings() {
      const { items } = await energyRepository.findReadings({ page: 1, limit: 1_000_000 });
      return items.map((r) => ({
        id: r.id,
        participantId: r.participantId,
        zoneId: r.zoneId,
        readingAt: r.recordedAt ?? r.readingAt,
        generatedKwh: r.generatedKwh,
        consumedKwh: r.consumedKwh,
        verificationStatus: r.verificationStatus,
      }));
    },

    async getListings() {
      if (!marketplaceRepository) return [];
      const { items } = await marketplaceRepository.findListings({
        page: 1,
        limit: 1_000_000,
        now: clock(),
      });
      return items.map((l) => ({
        id: l.id,
        sellerId: l.seller?.id ?? l.sellerId,
        zoneId: l.zone?.id ?? l.zoneId,
        quantityKwh: l.quantityKwh,
        remainingKwh: l.remainingKwh,
        pricePerKwh: l.pricePerKwh,
        status: l.status,
        createdAt: l.createdAt,
      }));
    },

    async getLedgerEntries() {
      if (tradeService?.listAllLedgerForReporting) {
        return tradeService.listAllLedgerForReporting();
      }
      if (!tradeStore) return [];
      const [participants, rawEntries] = await Promise.all([
        energyRepository.listParticipants(),
        Promise.resolve(tradeStore.read((tx) => tx.ledger.forActor(null))),
      ]);
      const zoneByParticipant = new Map(participants.map((p) => [p.id, p.zoneId]));
      const reversedIds = new Set(
        rawEntries
          .filter((e) => e.entryType === 'REVERSAL' && e.reversesLedgerId != null)
          .map((e) => String(e.reversesLedgerId)),
      );
      return rawEntries.map((e) => {
        const effectiveStatus =
          e.entryType === 'REVERSAL'
            ? 'reversal'
            : reversedIds.has(String(e.id))
              ? 'reversed'
              : e.status ?? 'completed';
        return {
          id: e.id,
          listingId: e.listingId,
          sellerId: e.sellerId,
          buyerId: e.buyerId,
          zoneId: e.zoneId ?? zoneByParticipant.get(e.sellerId) ?? null,
          quantityKwh: e.quantityKwh,
          pricePerKwh: e.pricePerKwh,
          totalAmount: e.totalCredits ?? e.totalAmount ?? 0,
          status: effectiveStatus,
          executedAt: e.createdAt ?? e.executedAt,
        };
      });
    },
  };
}

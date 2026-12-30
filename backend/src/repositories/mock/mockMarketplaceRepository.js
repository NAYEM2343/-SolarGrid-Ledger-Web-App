import { buildSeedListings } from './seedListings.js';
import { BD_UTC_OFFSET_MS, SELLABLE_SURPLUS_WINDOW_DAYS } from '../../config/bdAssumptions.js';
import { fromMilliKwh, subtractKwh, toMilliKwh } from '../../shared/energy.js';
import { valueOf } from '../../shared/money.js';

/**
 * In-memory marketplace repository (mock phase).
 *
 * Contract (every method async; a MySQL repository must match it):
 *
 *   dataSource, isDemoData
 *   runExclusive(work)                      -> Promise<result of work()>
 *       Runs `work` as one atomic unit with no other exclusive work
 *       interleaved. MySQL: START TRANSACTION + SELECT ... FOR UPDATE on the
 *       seller's listings, COMMIT/ROLLBACK. Every read-check-write sequence
 *       (create, edit, cancel) MUST run inside it.
 *   findListings({ zoneId, sellerId, status, minKwh, maxKwh, minPrice,
 *                  maxPrice, q, sort, page, limit, now })
 *                                           -> { items: ListingView[], total }
 *   getListingById(id, now)                 -> ListingView | null
 *   getListingCapacity(participantId, { excludeListingId, now })
 *        -> { verifiedSurplusKwh, committedKwh, availableKwh }
 *   insertListing(input)                    -> ListingView
 *   updateListing(id, fields, now)          -> ListingView
 *
 * EFFECTIVE STATUS: status 'open' with expiresAt <= now is reported as
 * 'expired' (no background job needed). Filters and sorting use it.
 *
 * COMMITTED ENERGY (what a seller can no longer offer again):
 *   open or filled listing  -> its full quantityKwh
 *   cancelled or expired    -> only what was already sold (quantity - remaining)
 *   ("expired" is the EFFECTIVE status at `now`, so a lapsed listing frees its unsold energy)
 * AVAILABLE = verified surplus - committed. Surplus comes from
 * meter_readings aggregated on their own (see mockEnergyRepository), then
 * listings are summed separately: never joined before aggregation.
 */
export function createMockMarketplaceRepository({
  energyRepository,
  now = new Date(),
  seedListings,
} = {}) {
  const listings = (seedListings ?? buildSeedListings(now)).map((listing) => ({ ...listing }));
  let nextId = listings.reduce((max, listing) => Math.max(max, listing.id), 0) + 1;
  let queue = Promise.resolve();

  const effectiveStatus = (listing, at) =>
    listing.status === 'open' && Date.parse(listing.expiresAt) <= at.getTime()
      ? 'expired'
      : listing.status;

  const committedMilli = (listing, at) => {
    const quantity = toMilliKwh(listing.quantityKwh);
    const status = effectiveStatus(listing, at);
    if (status === 'open' || status === 'filled') return quantity;
    return quantity - toMilliKwh(listing.remainingKwh); // cancelled/expired: sold part only
  };

  async function lookups() {
    const [participants, zones] = await Promise.all([
      energyRepository.listParticipants(),
      energyRepository.listZones(),
    ]);
    return {
      participantById: new Map(participants.map((p) => [p.id, p])),
      zoneById: new Map(zones.map((z) => [z.id, z])),
    };
  }

  function toView(listing, at, { participantById, zoneById }) {
    const seller = participantById.get(listing.sellerId);
    const zone = zoneById.get(seller.zoneId);
    return {
      id: listing.id,
      seller: { id: seller.id, name: seller.name, role: seller.role },
      zone: { id: zone.id, name: zone.name },
      quantityKwh: listing.quantityKwh,
      remainingKwh: listing.remainingKwh,
      soldKwh: subtractKwh(listing.quantityKwh, listing.remainingKwh),
      pricePerKwh: listing.pricePerKwh,
      remainingValue: valueOf(listing.remainingKwh, listing.pricePerKwh),
      status: effectiveStatus(listing, at),
      storedStatus: listing.status,
      createdAt: listing.createdAt,
      updatedAt: listing.updatedAt,
      expiresAt: listing.expiresAt,
    };
  }

  const SORTERS = {
    newest: (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id),
    price_asc: (a, b) => a.pricePerKwh - b.pricePerKwh || a.id - b.id,
    price_desc: (a, b) => b.pricePerKwh - a.pricePerKwh || a.id - b.id,
    quantity_asc: (a, b) => a.remainingKwh - b.remainingKwh || a.id - b.id,
    quantity_desc: (a, b) => b.remainingKwh - a.remainingKwh || a.id - b.id,
    expiry_soonest: (a, b) => (a.expiresAt < b.expiresAt ? -1 : a.expiresAt > b.expiresAt ? 1 : a.id - b.id),
  };

  return {
    dataSource: 'mock',
    isDemoData: true,

    // Serialises all exclusive work, like a row-locking transaction would.
    runExclusive(work) {
      const run = queue.then(work, work);
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },

    async findListings(filters) {
      const { zoneId, sellerId, status, minKwh, maxKwh, minPrice, maxPrice, q, sort, page, limit, now: at } =
        filters;
      const context = await lookups();
      const needle = q ? q.toLowerCase() : null;

      const views = listings
        .map((listing) => toView(listing, at, context))
        .filter((view) => zoneId === undefined || view.zone.id === zoneId)
        .filter((view) => sellerId === undefined || view.seller.id === sellerId)
        .filter((view) => status === undefined || view.status === status)
        .filter((view) => minKwh === undefined || view.remainingKwh >= minKwh)
        .filter((view) => maxKwh === undefined || view.remainingKwh <= maxKwh)
        .filter((view) => minPrice === undefined || view.pricePerKwh >= minPrice)
        .filter((view) => maxPrice === undefined || view.pricePerKwh <= maxPrice)
        .filter((view) => needle === null || view.seller.name.toLowerCase().includes(needle))
        .sort(SORTERS[sort]);

      const start = (page - 1) * limit;
      return { items: views.slice(start, start + limit), total: views.length };
    },

    async getListingById(id, at) {
      const listing = listings.find((candidate) => candidate.id === id);
      if (!listing) return null;
      return toView(listing, at, await lookups());
    },

    async getListingCapacity(
      participantId,
      { excludeListingId, now: at = new Date(), windowDays = SELLABLE_SURPLUS_WINDOW_DAYS } = {},
    ) {
      let sinceMs = null;
      if (windowDays !== null && windowDays > 0) {
        const dhakaNow = new Date(at.getTime() + BD_UTC_OFFSET_MS);
        const dhakaTodayStartMs =
          Date.UTC(dhakaNow.getUTCFullYear(), dhakaNow.getUTCMonth(), dhakaNow.getUTCDate()) -
          BD_UTC_OFFSET_MS;
        sinceMs = dhakaTodayStartMs - (windowDays - 1) * 86_400_000;
      }
      const surplus = await energyRepository.sumVerifiedSurplusKwh(participantId, { sinceMs });
      // Prevent double-selling:
      // - ALL unexpired open listings remain reserved (even if created > windowDays ago!).
      // - Sold energy from listings created inside the window also stays committed.
      let committed = 0;
      let reservedOpen = 0;
      for (const listing of listings) {
        if (listing.sellerId !== participantId || listing.id === excludeListingId) continue;
        const status = effectiveStatus(listing, at);
        if (status === 'open') {
          const openMilli = toMilliKwh(listing.remainingKwh);
          reservedOpen += openMilli;
          committed += toMilliKwh(listing.quantityKwh);
        } else if (sinceMs === null || Date.parse(listing.createdAt) >= sinceMs) {
          committed += committedMilli(listing, at);
        }
      }
      const committedKwh = fromMilliKwh(committed);
      const reservedOpenKwh = fromMilliKwh(reservedOpen);
      return {
        verifiedSurplusKwh: surplus,
        simulatedAvailableSurplusKwh: surplus,
        committedKwh,
        reservedOpenKwh,
        availableKwh: Math.max(0, subtractKwh(surplus, committedKwh)),
        windowDays,
        windowStartAt: sinceMs !== null ? new Date(sinceMs).toISOString() : null,
        isSimulated: true,
      };
    },

    async insertListing({ sellerId, quantityKwh, pricePerKwh, expiresAt, now: at }) {
      const stamp = at.toISOString();
      const listing = {
        id: nextId,
        sellerId,
        quantityKwh,
        remainingKwh: quantityKwh,
        pricePerKwh,
        status: 'open',
        createdAt: stamp,
        updatedAt: stamp,
        expiresAt,
      };
      nextId += 1;
      listings.push(listing);
      return toView(listing, at, await lookups());
    },

    async updateListing(id, fields, at) {
      const listing = listings.find((candidate) => candidate.id === id);
      Object.assign(listing, fields, { updatedAt: at.toISOString() });
      return toView(listing, at, await lookups());
    },

    readRaw(id) {
      const listing = listings.find((candidate) => String(candidate.id) === String(id));
      return listing ? { ...listing } : null;
    },

    writeRaw(id, row) {
      const idx = listings.findIndex((candidate) => String(candidate.id) === String(id));
      if (idx >= 0) listings[idx] = { ...row };
      else listings.push({ ...row });
    },
  };
}

import { PRICE_UNIT } from '../../shared/constants.js';
import { LISTING_SELLER_ROLES } from '../../shared/constants.js';
import { toMilliKwh } from '../../shared/energy.js';
import { formatTaka } from '../../shared/money.js';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';

export function createListingsService({
  marketplaceRepository,
  energyRepository = null,
  operationsRepository = null,
  clock,
}) {
  const repository = marketplaceRepository;

  const baseMeta = (actor) => ({
    unit: 'kWh',
    currency: PRICE_UNIT,
    actingAs: actor ? { id: actor.id, name: actor.name } : null,
    dataSource: repository.dataSource,
    isDemoData: repository.isDemoData,
  });

  // What the acting participant may do, decided here from server data. The
  // frontend only displays these flags; it never decides permissions, and the
  // write endpoints re-check everything regardless.
  const withActions = (view, actor) => {
    const own = actor !== null && actor.id === view.seller.id;
    const live = view.status === 'open';
    return { ...view, actions: { canEdit: own && live, canCancel: own && live } };
  };

  const notOpen = (view) =>
    new AppError(409, 'LISTING_NOT_OPEN', `This listing is ${view.status} and can no longer be changed.`, [
      { field: 'status', message: `Listing is ${view.status}.` },
    ]);

  async function loadOwned(id, actor, at) {
    const view = await repository.getListingById(id, at);
    if (!view) throw new NotFoundError(`Listing ${id} was not found.`);
    if (view.seller.id !== actor.id) {
      throw new ForbiddenError('Only the seller can change this listing.');
    }
    if (view.status !== 'open') throw notOpen(view);
    return view;
  }

  const insufficient = (availableKwh) =>
    new AppError(
      409,
      'INSUFFICIENT_SURPLUS',
      `You can offer at most ${availableKwh} kWh: your verified surplus minus energy already listed or sold.`,
      [{ field: 'quantityKwh', message: `At most ${availableKwh} kWh is available to list.` }],
    );

  async function enforceZoneTariffPrice(actor, pricePerKwh) {
    if (!operationsRepository || pricePerKwh === undefined) return;
    let zoneId = actor.zoneId ?? actor.zone?.id ?? null;
    if (zoneId === null && energyRepository) {
      const p = await energyRepository.getParticipantById(actor.id);
      zoneId = p?.zoneId ?? null;
    }
    if (zoneId === null) return;
    const tariff = await operationsRepository.getActiveTariffByZone(zoneId);
    if (!tariff) return;
    if (pricePerKwh < tariff.minPricePerKwh || pricePerKwh > tariff.maxPricePerKwh) {
      throw new AppError(
        400,
        'TARIFF_PRICE_OUT_OF_RANGE',
        `Price ${formatTaka(pricePerKwh)}/kWh is outside your zone tariff range (${formatTaka(tariff.minPricePerKwh)}–${formatTaka(tariff.maxPricePerKwh)}/kWh for ${tariff.planName}).`,
        [
          {
            field: 'pricePerKwh',
            message: `Must be between ${formatTaka(tariff.minPricePerKwh)} and ${formatTaka(tariff.maxPricePerKwh)}/kWh (${tariff.planName}).`,
          },
        ],
      );
    }
  }

  return {
    async list(filters, actor) {
      const { items, total } = await repository.findListings({ ...filters, now: clock() });
      return {
        data: items.map((view) => withActions(view, actor)),
        meta: {
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.ceil(total / filters.limit),
          sort: filters.sort,
          filters: {
            zoneId: filters.zoneId ?? null,
            sellerId: filters.sellerId ?? null,
            status: filters.status ?? null,
            minKwh: filters.minKwh ?? null,
            maxKwh: filters.maxKwh ?? null,
            minPrice: filters.minPrice ?? null,
            maxPrice: filters.maxPrice ?? null,
            q: filters.q ?? null,
          },
          ...baseMeta(actor),
        },
      };
    },

    async get(id, actor) {
      const view = await repository.getListingById(id, clock());
      if (!view) throw new NotFoundError(`Listing ${id} was not found.`);
      return { data: withActions(view, actor), meta: baseMeta(actor) };
    },

    // The seller is the acting participant; the zone comes from that
    // participant's record. Neither is read from the request body.
    async create(actor, input) {
      if (actor.role === 'operator') {
        throw new AppError(403, 'OPERATOR_CANNOT_TRADE', 'Operators cannot create listings or trade energy.');
      }
      if (!LISTING_SELLER_ROLES.includes(actor.role)) {
        throw new ForbiddenError(`Only prosumers can create listings (this participant is a ${actor.role}).`);
      }
      await enforceZoneTariffPrice(actor, input.pricePerKwh);
      const at = clock();
      const view = await repository.runExclusive(async () => {
        const capacity = await repository.getListingCapacity(actor.id, { now: at });
        if (toMilliKwh(input.quantityKwh) > toMilliKwh(capacity.availableKwh)) {
          throw insufficient(capacity.availableKwh);
        }
        return repository.insertListing({ sellerId: actor.id, ...input, now: at });
      });
      return { data: withActions(view, actor), meta: baseMeta(actor) };
    },

    // Edit rules: seller only, listing must still be open (not filled,
    // cancelled or expired). Quantity may not drop to or below what is
    // already sold, and may only grow within the seller's available surplus.
    async update(id, actor, patch) {
      const at = clock();
      const view = await repository.runExclusive(async () => {
        const current = await loadOwned(id, actor, at);
        const fields = {};

        if (patch.pricePerKwh !== undefined) {
          await enforceZoneTariffPrice(actor, patch.pricePerKwh);
          fields.pricePerKwh = patch.pricePerKwh;
        }
        if (patch.expiresAt !== undefined) fields.expiresAt = patch.expiresAt;

        if (patch.quantityKwh !== undefined) {
          if (toMilliKwh(patch.quantityKwh) <= toMilliKwh(current.soldKwh)) {
            throw new ValidationError([
              {
                field: 'quantityKwh',
                message: `Must be greater than the ${current.soldKwh} kWh already sold. Cancel the listing instead.`,
              },
            ]);
          }
          if (patch.quantityKwh > current.quantityKwh) {
            const capacity = await repository.getListingCapacity(actor.id, {
              excludeListingId: id,
              now: at,
            });
            if (toMilliKwh(patch.quantityKwh) > toMilliKwh(capacity.availableKwh)) {
              throw insufficient(capacity.availableKwh);
            }
          }
          fields.quantityKwh = patch.quantityKwh;
          fields.remainingKwh = (toMilliKwh(patch.quantityKwh) - toMilliKwh(current.soldKwh)) / 1000;
        }

        return repository.updateListing(id, fields, at);
      });
      return { data: withActions(view, actor), meta: baseMeta(actor) };
    },

    // Cancel rules: seller only, open listings only. Cancelling twice, or
    // cancelling a filled/expired listing, is a 409.
    async cancel(id, actor) {
      const at = clock();
      const view = await repository.runExclusive(async () => {
        await loadOwned(id, actor, at);
        return repository.updateListing(id, { status: 'cancelled' }, at);
      });
      return { data: withActions(view, actor), meta: baseMeta(actor) };
    },
  };
}

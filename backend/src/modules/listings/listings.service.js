import listingsRepository from '../../repositories/mock/listingsRepository.js';
import { getParticipantOrThrow } from '../participants/participants.service.js';
import { getZoneOrThrow } from '../zones/zones.service.js';
import { ApiError } from '../../shared/apiResponse.js';
import { createValidationCollector, isInteger, isPositiveFiniteNumber, isIsoDateString } from '../../shared/validate.js';
import { PARTICIPANT_ROLES, LISTING_STATUSES } from '../../shared/constants.js';

export function listListings(filters = {}) {
  if (filters.zoneId !== undefined) getZoneOrThrow(filters.zoneId);
  if (filters.sellerId !== undefined) getParticipantOrThrow(filters.sellerId);
  return listingsRepository.list(filters);
}

/**
 * @throws {ApiError} 404 LISTING_NOT_FOUND if no such listing
 */
export function getListingOrThrow(id) {
  const listing = listingsRepository.getById(id);
  if (!listing) {
    throw new ApiError(`Energy listing ${id} was not found.`, { status: 404, code: 'LISTING_NOT_FOUND' });
  }
  return listing;
}

/**
 * Creates an energy listing after validating:
 *  - sellerId references a real participant (service-layer FK check)
 *  - the seller's role is 'prosumer' — only prosumers list surplus energy
 *  - zoneId matches the seller's own zone
 *  - quantityKwh and pricePerKwhCredits are positive numbers
 *  - expiresAt, if supplied, is a valid ISO date in the future
 */
export function createListing(data = {}) {
  const v = createValidationCollector();

  if (!isInteger(data.sellerId)) v.addError('sellerId', 'is required and must be an integer.');
  if (!isPositiveFiniteNumber(data.quantityKwh)) v.addError('quantityKwh', 'is required and must be a number > 0.');
  if (!isPositiveFiniteNumber(data.pricePerKwhCredits)) {
    v.addError('pricePerKwhCredits', 'is required and must be a number > 0.');
  }
  if (data.expiresAt !== undefined && !isIsoDateString(data.expiresAt)) {
    v.addError('expiresAt', 'must be a valid ISO 8601 date string if provided.');
  }
  v.throwIfErrors();

  const seller = getParticipantOrThrow(data.sellerId);

  if (seller.role !== PARTICIPANT_ROLES.PROSUMER) {
    throw new ApiError('Only prosumers may create an energy listing.', {
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'sellerId', message: `participant role is "${seller.role}", expected "prosumer".` }],
    });
  }

  if (data.zoneId !== undefined && data.zoneId !== seller.zoneId) {
    throw new ApiError('zoneId does not match the seller\'s own zone.', {
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'zoneId', message: `must equal the seller's zoneId (${seller.zoneId}).` }],
    });
  }

  if (data.expiresAt !== undefined && Date.parse(data.expiresAt) <= Date.now()) {
    throw new ApiError('expiresAt must be in the future.', {
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'expiresAt', message: 'must be later than the current time.' }],
    });
  }

  return listingsRepository.create({
    sellerId: seller.id,
    zoneId: seller.zoneId,
    quantityKwh: data.quantityKwh,
    remainingKwh: data.quantityKwh,
    pricePerKwhCredits: data.pricePerKwhCredits,
    status: LISTING_STATUSES.OPEN,
    expiresAt: data.expiresAt ?? null,
  });
}

/**
 * Only an OPEN listing may be cancelled.
 * @throws {ApiError} 404 LISTING_NOT_FOUND | 409 LISTING_NOT_CANCELLABLE
 */
export function cancelListing(id) {
  const listing = getListingOrThrow(id);

  if (listing.status !== LISTING_STATUSES.OPEN) {
    throw new ApiError(`Listing ${id} cannot be cancelled because its status is "${listing.status}".`, {
      status: 409,
      code: 'LISTING_NOT_CANCELLABLE',
    });
  }

  return listingsRepository.update(id, { status: LISTING_STATUSES.CANCELLED });
}

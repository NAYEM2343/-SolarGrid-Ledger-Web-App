import listingsRepository from '../../repositories/mock/listingsRepository.js';
import participantsRepository from '../../repositories/mock/participantsRepository.js';
import ledgerRepository from '../../repositories/mock/ledgerRepository.js';
import { getParticipantOrThrow } from '../participants/participants.service.js';
import { getListingOrThrow } from '../listings/listings.service.js';
import { ApiError } from '../../shared/apiResponse.js';
import { createValidationCollector, isInteger, isPositiveFiniteNumber } from '../../shared/validate.js';
import { round2 } from '../../shared/number.js';
import { LISTING_STATUSES, LEDGER_STATUSES, PARTICIPANT_ROLES } from '../../shared/constants.js';

/**
 * Validates a proposed trade and computes every server-derived figure,
 * WITHOUT writing anything. This is both:
 *  - the implementation behind a future "preview trade before confirmation"
 *    endpoint (README core feature #3), and
 *  - the single validation path executeTrade() below runs before it writes
 *    anything, so the two can never disagree about what's a valid trade.
 *
 * Security rule (README): "The backend must derive the seller, price, total
 * amount, wallet effects, and remaining listing quantity from trusted
 * server-side data. Do not trust client-submitted totals, seller IDs,
 * balances, listing status, or remaining quantity." Accordingly, the only
 * client-supplied values used here are `listingId`, `buyerId`, and
 * `quantityKwh` — seller, price, and total are always read fresh from the
 * stored listing.
 *
 * @throws {ApiError}
 *   400/422 VALIDATION_ERROR  - malformed input
 *   404 LISTING_NOT_FOUND / PARTICIPANT_NOT_FOUND
 *   409 LISTING_NOT_OPEN, INSUFFICIENT_LISTING_QUANTITY, INSUFFICIENT_BALANCE,
 *       SELF_TRADE_NOT_ALLOWED
 */
export function previewTrade({ listingId, buyerId, quantityKwh }) {
  const v = createValidationCollector();
  if (!isInteger(listingId)) v.addError('listingId', 'is required and must be an integer.');
  if (!isInteger(buyerId)) v.addError('buyerId', 'is required and must be an integer.');
  if (!isPositiveFiniteNumber(quantityKwh)) v.addError('quantityKwh', 'is required and must be a number > 0.');
  v.throwIfErrors();

  const listing = getListingOrThrow(listingId); // 404 LISTING_NOT_FOUND
  const buyer = getParticipantOrThrow(buyerId); // 404 PARTICIPANT_NOT_FOUND
  const seller = getParticipantOrThrow(listing.sellerId); // should always exist; defensive

  if (buyer.role === PARTICIPANT_ROLES.OPERATOR) {
    throw new ApiError('Operators cannot execute energy trades.', {
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'buyerId', message: 'operator participants cannot buy energy.' }],
    });
  }

  if (buyer.id === seller.id) {
    throw new ApiError('A participant cannot buy their own listing.', {
      status: 409,
      code: 'SELF_TRADE_NOT_ALLOWED',
    });
  }

  if (listing.status !== LISTING_STATUSES.OPEN) {
    throw new ApiError(`Listing ${listingId} is not open (status: "${listing.status}").`, {
      status: 409,
      code: 'LISTING_NOT_OPEN',
    });
  }

  if (quantityKwh > listing.remainingKwh) {
    throw new ApiError(
      `Requested quantity (${quantityKwh} kWh) exceeds the listing's remaining quantity (${listing.remainingKwh} kWh).`,
      { status: 409, code: 'INSUFFICIENT_LISTING_QUANTITY' }
    );
  }

  // --- everything below is derived from trusted server-side data only ---
  const pricePerKwhCredits = listing.pricePerKwhCredits;
  const totalAmountCredits = round2(quantityKwh * pricePerKwhCredits);

  if (buyer.walletBalanceCredits < totalAmountCredits) {
    throw new ApiError(
      `Buyer's balance (${buyer.walletBalanceCredits} credits) is insufficient for this trade (${totalAmountCredits} credits).`,
      { status: 409, code: 'INSUFFICIENT_BALANCE' }
    );
  }

  const remainingKwhAfter = round2(listing.remainingKwh - quantityKwh);
  const listingStatusAfter = remainingKwhAfter === 0 ? LISTING_STATUSES.COMPLETED : LISTING_STATUSES.OPEN;

  return {
    zoneId: listing.zoneId,
    listingId: listing.id,
    buyerId: buyer.id,
    sellerId: seller.id,
    quantityKwh,
    pricePerKwhCredits,
    totalAmountCredits,
    listingStatusBefore: listing.status,
    listingStatusAfter,
    remainingKwhBefore: listing.remainingKwh,
    remainingKwhAfter,
    buyerBalanceBefore: buyer.walletBalanceCredits,
    buyerBalanceAfter: round2(buyer.walletBalanceCredits - totalAmountCredits),
    sellerBalanceBefore: seller.walletBalanceCredits,
    sellerBalanceAfter: round2(seller.walletBalanceCredits + totalAmountCredits),
  };
}

/**
 * Executes a trade as one logical all-or-nothing operation: the listing's
 * remaining quantity/status, both participants' wallet balances, and a new
 * ledger entry must all succeed together or none of them happen.
 *
 * In-memory implementation note: Node is single-threaded and every write
 * below is synchronous, so there is no interleaving risk from a second
 * request. The try/catch + manual rollback exists purely as defense in
 * depth against an unexpected runtime failure between writes (e.g. a record
 * disappearing), NOT as a substitute for the real transaction (COMMIT /
 * ROLLBACK) the MySQL implementation of this same function must use.
 */
export function executeTrade(input) {
  const preview = previewTrade(input); // throws before anything is written

  const rollbackSteps = [];
  try {
    const updatedListing = listingsRepository.update(preview.listingId, {
      remainingKwh: preview.remainingKwhAfter,
      status: preview.listingStatusAfter,
    });
    if (!updatedListing) throw new Error(`listing ${preview.listingId} vanished during trade execution`);
    rollbackSteps.push(() =>
      listingsRepository.update(preview.listingId, {
        remainingKwh: preview.remainingKwhBefore,
        status: preview.listingStatusBefore,
      })
    );

    const updatedBuyer = participantsRepository.adjustWalletBalance(preview.buyerId, -preview.totalAmountCredits);
    if (!updatedBuyer) throw new Error(`buyer ${preview.buyerId} vanished during trade execution`);
    rollbackSteps.push(() => participantsRepository.adjustWalletBalance(preview.buyerId, preview.totalAmountCredits));

    const updatedSeller = participantsRepository.adjustWalletBalance(preview.sellerId, preview.totalAmountCredits);
    if (!updatedSeller) throw new Error(`seller ${preview.sellerId} vanished during trade execution`);
    rollbackSteps.push(() => participantsRepository.adjustWalletBalance(preview.sellerId, -preview.totalAmountCredits));

    const ledgerEntry = ledgerRepository.create({
      listingId: preview.listingId,
      buyerId: preview.buyerId,
      sellerId: preview.sellerId,
      zoneId: preview.zoneId,
      quantityKwh: preview.quantityKwh,
      pricePerKwhCredits: preview.pricePerKwhCredits,
      totalAmountCredits: preview.totalAmountCredits,
      status: LEDGER_STATUSES.COMPLETED,
      settledAt: new Date().toISOString(),
    });

    return { listing: updatedListing, buyer: updatedBuyer, seller: updatedSeller, ledgerEntry };
  } catch (err) {
    for (const undo of rollbackSteps.reverse()) {
      try {
        undo();
      } catch {
        // Best-effort rollback; the original error below is what we report.
      }
    }
    throw new ApiError('Trade execution failed; no changes were kept.', {
      status: 500,
      code: 'TRADE_EXECUTION_FAILED',
    });
  }
}

export function listLedger(filters = {}) {
  if (filters.buyerId !== undefined) getParticipantOrThrow(filters.buyerId);
  if (filters.sellerId !== undefined) getParticipantOrThrow(filters.sellerId);
  if (filters.listingId !== undefined) getListingOrThrow(filters.listingId);
  return ledgerRepository.list(filters);
}

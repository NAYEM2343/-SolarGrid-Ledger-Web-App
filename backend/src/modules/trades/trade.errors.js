export class TradeError extends Error {
  constructor(code, status, message, details) {
    super(message);
    this.name = 'TradeError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const tradeErrors = {
  validation: (m, d) => new TradeError('VALIDATION_ERROR', 400, m, d),
  keyRequired: () =>
    new TradeError(
      'IDEMPOTENCY_KEY_REQUIRED',
      400,
      'An Idempotency-Key header (8-128 chars: letters, digits, "_" or "-") is required.',
    ),
  unauthenticated: () => new TradeError('UNAUTHENTICATED', 401, 'Participant identity required.'),
  operatorCannotTrade: () =>
    new TradeError('OPERATOR_CANNOT_TRADE', 403, 'Operators cannot buy energy or execute trades.'),
  roleNotAllowed: () =>
    new TradeError('OPERATOR_CANNOT_TRADE', 403, 'Operators cannot buy energy or execute trades.'),
  operatorOnly: () =>
    new TradeError('OPERATOR_ONLY', 403, 'Only an active grid operator can perform this action.'),
  selfTrade: () =>
    new TradeError('SELF_TRADE_NOT_ALLOWED', 403, 'You cannot buy from your own listing.'),
  crossZoneNotAllowed: (reason) =>
    new TradeError(
      'CROSS_ZONE_TRADE_NOT_ALLOWED',
      403,
      reason || 'Cross-microgrid trading is prohibited: buyer and seller must be in the same microgrid.',
    ),
  microgridOffline: (reason) =>
    new TradeError(
      'MICROGRID_OFFLINE',
      409,
      reason || 'This microgrid is offline and cannot execute this trade.',
    ),
  interconnectionExceeded: (reason) =>
    new TradeError(
      'INTERCONNECTION_CAPACITY_EXCEEDED',
      409,
      reason || 'Requested transfer exceeds active interconnection capacity.',
    ),
  listingNotFound: () => new TradeError('LISTING_NOT_FOUND', 404, 'Listing not found.'),
  tradeNotFound: () => new TradeError('TRADE_NOT_FOUND', 404, 'Trade not found.'),
  ledgerNotFound: () => new TradeError('LEDGER_ENTRY_NOT_FOUND', 404, 'Ledger entry not found.'),
  listingUnavailable: (reason) =>
    new TradeError('LISTING_UNAVAILABLE', 409, `This listing is not available (${reason}).`, { reason }),
  insufficient: (availableKwh, requestedKwh) =>
    new TradeError(
      'INSUFFICIENT_QUANTITY',
      409,
      `Only ${availableKwh} kWh is available; you requested ${requestedKwh} kWh.`,
      { availableKwh, requestedKwh },
    ),
  insufficientBalance: (balanceCredits, requiredCredits) =>
    new TradeError(
      'INSUFFICIENT_BALANCE',
      409,
      `Insufficient wallet balance (৳${Number(balanceCredits).toFixed(2)} demo money available; ৳${Number(requiredCredits).toFixed(2)} required).`,
      { balanceCredits, requiredCredits },
    ),
  insufficientSellerBalance: (balanceCredits, requiredCredits) =>
    new TradeError(
      'INSUFFICIENT_SELLER_BALANCE',
      409,
      `Seller wallet balance (৳${Number(balanceCredits).toFixed(2)} demo money) is too low to refund ৳${Number(requiredCredits).toFixed(2)}.`,
      { balanceCredits, requiredCredits },
    ),
  alreadyReversed: () =>
    new TradeError('ALREADY_REVERSED', 409, 'This ledger entry has already been reversed.'),
  notReversible: () =>
    new TradeError('ENTRY_NOT_REVERSIBLE', 409, 'Only P2P_TRADE entries can be reversed.'),
  keyReused: () =>
    new TradeError('IDEMPOTENCY_KEY_REUSED', 409, 'This Idempotency-Key was already used for a different trade request.'),
};

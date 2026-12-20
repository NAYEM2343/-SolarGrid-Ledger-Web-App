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
    new TradeError('IDEMPOTENCY_KEY_REQUIRED', 400, 'An Idempotency-Key header (8-128 chars: letters, digits, "_" or "-") is required.'),
  unauthenticated: () => new TradeError('UNAUTHENTICATED', 401, 'Participant identity required.'),
  roleNotAllowed: () => new TradeError('ROLE_NOT_ALLOWED', 403, 'Operators cannot buy energy.'),
  selfTrade: () => new TradeError('SELF_TRADE_NOT_ALLOWED', 403, 'You cannot buy from your own listing.'),
  listingNotFound: () => new TradeError('LISTING_NOT_FOUND', 404, 'Listing not found.'),
  tradeNotFound: () => new TradeError('TRADE_NOT_FOUND', 404, 'Trade not found.'),
  listingUnavailable: (reason) => new TradeError('LISTING_UNAVAILABLE', 409, `This listing is not available (${reason}).`, { reason }),
  insufficient: (availableKwh, requestedKwh) =>
    new TradeError('INSUFFICIENT_QUANTITY', 409, `Only ${availableKwh} kWh is available; you requested ${requestedKwh} kWh.`, { availableKwh, requestedKwh }),
  keyReused: () => new TradeError('IDEMPOTENCY_KEY_REUSED', 409, 'This Idempotency-Key was already used for a different trade request.'),
};

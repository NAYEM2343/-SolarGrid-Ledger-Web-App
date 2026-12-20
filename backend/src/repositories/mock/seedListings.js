// DEMONSTRATION DATA ONLY. Fictional listings tied to the fictional seed
// participants. Dates are relative to `now` so the demo always has a mix of
// live and past listings; sizes keep every seller within their verified
// surplus (a test enforces this).
//
// Raw statuses are stored as written; "expired" is derived at read time from
// expiresAt, so listing 9 (still raw "open") appears as expired.

const DAY = 24 * 60 * 60 * 1000;

export function buildSeedListings(now = new Date()) {
  const at = (days) => new Date(now.getTime() + days * DAY).toISOString();
  const row = (id, sellerId, quantityKwh, remainingKwh, pricePerKwh, status, createdDays, expiresDays) => ({
    id,
    sellerId,
    quantityKwh,
    remainingKwh,
    pricePerKwh,
    status,
    createdAt: at(createdDays),
    updatedAt: at(createdDays),
    expiresAt: at(expiresDays),
  });

  return [
    row(1, 1, 40, 40, 8.5, 'open', -5, 5),
    row(2, 1, 25, 10, 9.25, 'open', -3, 4),
    row(3, 4, 60, 60, 8.0, 'open', -4, 3),
    row(4, 7, 80, 80, 6.9, 'open', -1, 10),
    row(5, 8, 35, 35, 9.9, 'open', -6, 2),
    row(6, 7, 20, 0, 7.2, 'filled', -9, 1),
    row(7, 4, 15, 15, 8.4, 'cancelled', -8, 1),
    row(8, 8, 25, 25, 8.8, 'open', -12, -1),
  ];
}

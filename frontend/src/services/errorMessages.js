// Shared mapping of backend domain & SQL integrity error codes into clear
// explanations that surface the exact DBMS/business rule enforced.

const ERROR_EXPLANATIONS = {
  SELF_TRADE_NOT_ALLOWED: {
    rule: 'CHECK (buyer_id <> seller_id)',
    text: 'You cannot buy energy from your own listing.',
  },
  SELF_TRADE_FORBIDDEN: {
    rule: 'CHECK (buyer_id <> seller_id)',
    text: 'You cannot buy energy from your own listing.',
  },
  OPERATOR_CANNOT_TRADE: {
    rule: 'Role-based segregation',
    text: 'Grid operators manage verification and reversals and cannot create listings or trade energy.',
  },
  OPERATOR_ONLY: {
    rule: 'Operator role enforcement',
    text: 'Only an active grid operator can perform this action.',
  },
  INSUFFICIENT_SURPLUS: {
    rule: 'Verified surplus capacity rule',
    text: 'Requested listing exceeds your verified net surplus minus already committed energy.',
  },
  INSUFFICIENT_BALANCE: {
    rule: 'CHECK (wallet_balance >= 0)',
    text: 'Your wallet balance is too low to settle this trade atomically.',
  },
  INSUFFICIENT_SELLER_BALANCE: {
    rule: 'CHECK (wallet_balance >= 0)',
    text: 'The seller does not have enough credits to fund this reversal without going negative.',
  },
  INSUFFICIENT_QUANTITY: {
    rule: 'CHECK (remaining_kwh >= 0)',
    text: 'Not enough unsold kWh remain on this listing for the requested quantity.',
  },
  LISTING_EXPIRED: {
    rule: 'Derived expiration rule',
    text: 'This listing has passed its UTC expiration timestamp and is no longer tradable.',
  },
  LISTING_NOT_OPEN: {
    rule: 'Listing state guard',
    text: 'Only open listings can be edited, cancelled, or purchased.',
  },
  LISTING_UNAVAILABLE: {
    rule: 'Listing availability guard',
    text: 'This listing is no longer open for trades.',
  },
  IDEMPOTENCY_KEY_REUSED: {
    rule: 'UNIQUE (buyer_id, idempotency_key)',
    text: 'This Idempotency-Key was already used with a different trade request payload.',
  },
  ALREADY_REVERSED: {
    rule: 'UNIQUE (reverses_ledger_id)',
    text: 'This ledger entry has already been reversed by an earlier REVERSAL entry.',
  },
  ENTRY_NOT_REVERSIBLE: {
    rule: 'Append-only ledger rule',
    text: 'Only original P2P_TRADE entries can be reversed; REVERSAL rows are immutable.',
  },
  ALREADY_VERIFIED: {
    rule: 'Reading verification guard',
    text: 'This meter reading has already been verified by an operator.',
  },
  DEMO_IDENTITY_REQUIRED: {
    rule: 'Actor scoping',
    text: 'Select a demo participant in the top identity bar to continue.',
  },
  UNAUTHENTICATED: {
    rule: 'Actor scoping',
    text: 'Select a demo participant in the top identity bar to continue.',
  },
};

export function formatDomainError(err) {
  if (!err) return 'An unexpected error occurred.';
  const mapped = ERROR_EXPLANATIONS[err.code];
  const base = err.message || mapped?.text || 'Request could not be completed.';
  if (mapped) {
    return `${base} (Rule enforced: ${mapped.rule})`;
  }
  return base;
}

export function getErrorRule(code) {
  return ERROR_EXPLANATIONS[code]?.rule ?? null;
}

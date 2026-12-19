/**
 * PREVIEW-ONLY validation for the demo listing form.
 * The backend remains the source of truth (README: never trust client-submitted
 * seller, price, totals, or availability). These limits are placeholders to be
 * replaced by the API's validation rules.
 */
export const LISTING_LIMITS = { maxQuantityKwh: 500, maxPricePerKwh: 50 };

export function validateListingDraft(draft, now = new Date()) {
  const errors = {};

  if (!draft.sellerId) errors.sellerId = 'Choose a seller.';

  const quantity = Number(draft.quantityKwh);
  if (draft.quantityKwh === '' || Number.isNaN(quantity)) {
    errors.quantityKwh = 'Enter the energy amount in kWh.';
  } else if (quantity <= 0) {
    errors.quantityKwh = 'Energy amount must be greater than 0 kWh.';
  } else if (quantity > LISTING_LIMITS.maxQuantityKwh) {
    errors.quantityKwh = `Energy amount cannot exceed ${LISTING_LIMITS.maxQuantityKwh} kWh.`;
  }

  const price = Number(draft.pricePerKwh);
  if (draft.pricePerKwh === '' || Number.isNaN(price)) {
    errors.pricePerKwh = 'Enter a price per kWh.';
  } else if (price <= 0) {
    errors.pricePerKwh = 'Price must be greater than 0.';
  } else if (price > LISTING_LIMITS.maxPricePerKwh) {
    errors.pricePerKwh = `Price cannot exceed ${LISTING_LIMITS.maxPricePerKwh} per kWh.`;
  }

  if (!draft.expiresOn) {
    errors.expiresOn = 'Choose an expiry date.';
  } else {
    const expiry = new Date(`${draft.expiresOn}T23:59:59`);
    if (Number.isNaN(expiry.getTime()) || expiry <= now) errors.expiresOn = 'Expiry date must be in the future.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/** Preview of quantity x price. The server computes the real total. */
export function estimateTotal(draft) {
  const quantity = Number(draft.quantityKwh);
  const price = Number(draft.pricePerKwh);
  if (draft.quantityKwh === '' || draft.pricePerKwh === '' || !(quantity > 0) || !(price > 0)) return null;
  return quantity * price;
}

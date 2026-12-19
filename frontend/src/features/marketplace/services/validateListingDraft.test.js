import { estimateTotal, validateListingDraft } from './validateListingDraft.js';

const NOW = new Date('2026-12-19T00:00:00');
const valid = { sellerId: 'PT-003', quantityKwh: '40', pricePerKwh: '7.5', expiresOn: '2026-12-25' };

describe('validateListingDraft', () => {
  it('accepts a valid draft', () => {
    expect(validateListingDraft(valid, NOW)).toEqual({ valid: true, errors: {} });
  });

  it('reports every missing field', () => {
    const { valid: ok, errors } = validateListingDraft({ sellerId: '', quantityKwh: '', pricePerKwh: '', expiresOn: '' }, NOW);
    expect(ok).toBe(false);
    expect(Object.keys(errors).sort()).toEqual(['expiresOn', 'pricePerKwh', 'quantityKwh', 'sellerId']);
  });

  it('rejects zero, negative, and oversized numbers', () => {
    expect(validateListingDraft({ ...valid, quantityKwh: '0' }, NOW).errors.quantityKwh).toMatch(/greater than 0/);
    expect(validateListingDraft({ ...valid, pricePerKwh: '-1' }, NOW).errors.pricePerKwh).toMatch(/greater than 0/);
    expect(validateListingDraft({ ...valid, quantityKwh: '501' }, NOW).errors.quantityKwh).toMatch(/exceed/);
  });

  it('rejects an expiry in the past', () => {
    expect(validateListingDraft({ ...valid, expiresOn: '2026-12-01' }, NOW).errors.expiresOn).toMatch(/future/);
  });
});

describe('estimateTotal', () => {
  it('multiplies quantity by price', () => expect(estimateTotal(valid)).toBe(300));
  it('returns null until both values are usable', () => {
    expect(estimateTotal({ ...valid, quantityKwh: '' })).toBeNull();
    expect(estimateTotal({ ...valid, pricePerKwh: '0' })).toBeNull();
  });
});

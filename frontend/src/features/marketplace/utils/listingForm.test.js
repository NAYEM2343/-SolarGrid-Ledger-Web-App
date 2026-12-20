import { describe, expect, it } from 'vitest';
import { validateFilterDraft } from '../hooks/useListingFilters.js';
import {
  buildPayload, expiryToIso, fieldErrorsFromApi, initialValuesFor, previewValue, validateListingForm,
} from './listingForm.js';

const NOW = new Date('2026-12-19T00:00:00Z');
const ok = { quantityKwh: '10', pricePerKwh: '8.5', expiresOn: '' };
const check = (patch, options = {}) => validateListingForm({ ...ok, ...patch }, { now: NOW, ...options });

describe('validateListingForm', () => {
  it('accepts valid values, with the expiry optional', () => {
    expect(check({})).toEqual({});
    expect(check({ expiresOn: '2026-12-25' })).toEqual({});
  });

  it.each([
    ['empty quantity', { quantityKwh: '' }, /required/],
    ['negative quantity', { quantityKwh: '-5' }, /Negative values are not allowed/],
    ['zero quantity', { quantityKwh: '0' }, /greater than zero/],
    ['text quantity', { quantityKwh: 'abc' }, /must be a number/],
    ['4-decimal quantity', { quantityKwh: '1.2345' }, /at most 3 decimal/],
    ['huge quantity', { quantityKwh: '10001' }, /between 0.001 and 10000/],
    ['exponent notation', { quantityKwh: '1e3' }, /must be a number/],
  ])('rejects %s', (_label, patch, message) => {
    expect(check(patch).quantityKwh).toMatch(message);
  });

  it.each([
    ['empty price', { pricePerKwh: '' }, /required/],
    ['negative price', { pricePerKwh: '-1' }, /Negative values are not allowed/],
    ['zero price', { pricePerKwh: '0' }, /greater than zero/],
    ['3-decimal price', { pricePerKwh: '8.255' }, /at most 2 decimal/],
    ['price above the maximum', { pricePerKwh: '1000.01' }, /between 0.01 and 1000/],
  ])('rejects %s', (_label, patch, message) => {
    expect(check(patch).pricePerKwh).toMatch(message);
  });

  it('rejects an expiry in the past or beyond 30 days, and accepts the end of today', () => {
    expect(check({ expiresOn: '2026-12-18' }).expiresOn).toMatch(/past/);
    expect(check({ expiresOn: '2027-01-19' }).expiresOn).toMatch(/within 30 days/);
    expect(check({ expiresOn: '2026-12-19' })).toEqual({});
    expect(check({ expiresOn: 'soon' }).expiresOn).toMatch(/valid date/);
  });

  it('checks quantity against the server-provided available kWh (create only)', () => {
    expect(check({ quantityKwh: '60.001' }, { availableKwh: 60 }).quantityKwh).toMatch(/above the 60 kWh/);
    expect(check({ quantityKwh: '60' }, { availableKwh: 60 })).toEqual({});
  });
});

describe('buildPayload', () => {
  it('create sends only quantity, price and (optionally) expiry: never a seller, status or total', () => {
    expect(buildPayload(ok, { mode: 'create' })).toEqual({ quantityKwh: 10, pricePerKwh: 8.5 });
    expect(buildPayload({ ...ok, expiresOn: '2026-12-25' }, { mode: 'create' })).toEqual({
      quantityKwh: 10, pricePerKwh: 8.5, expiresAt: '2026-12-25T23:59:59Z',
    });
  });

  it('edit sends only changed fields, and null when nothing changed', () => {
    const initial = { quantityKwh: '10', pricePerKwh: '8.5', expiresOn: '2026-12-25' };
    expect(buildPayload({ ...initial }, { mode: 'edit', initial })).toBeNull();
    expect(buildPayload({ ...initial, pricePerKwh: '9' }, { mode: 'edit', initial })).toEqual({ pricePerKwh: 9 });
    expect(buildPayload({ ...initial, quantityKwh: '12', expiresOn: '2026-12-30' }, { mode: 'edit', initial })).toEqual({
      quantityKwh: 12, expiresAt: expiryToIso('2026-12-30'),
    });
  });

  it('prefills edit values from a listing', () => {
    expect(initialValuesFor({ quantityKwh: 4, pricePerKwh: 9.25, expiresAt: '2026-12-22T00:00:00.000Z' })).toEqual({
      quantityKwh: '4', pricePerKwh: '9.25', expiresOn: '2026-12-22',
    });
  });
});

describe('previewValue', () => {
  it('estimates in whole cents and is null for invalid input', () => {
    expect(previewValue({ quantityKwh: '6', pricePerKwh: '7.75' })).toBe(46.5);
    expect(previewValue({ quantityKwh: '0.333', pricePerKwh: '0.01' })).toBe(0);
    expect(previewValue({ quantityKwh: '-1', pricePerKwh: '7' })).toBeNull();
  });
});

describe('fieldErrorsFromApi', () => {
  it('maps API field names onto form fields and keeps the rest', () => {
    const error = { details: [
      { field: 'quantityKwh', message: 'q' }, { field: 'expiresAt', message: 'e' }, { field: 'status', message: 's' },
    ] };
    expect(fieldErrorsFromApi(error)).toEqual({
      fields: { quantityKwh: 'q', expiresOn: 'e' },
      other: [{ field: 'status', message: 's' }],
    });
    expect(fieldErrorsFromApi(null)).toEqual({ fields: {}, other: [] });
  });
});

describe('validateFilterDraft', () => {
  const draft = { minKwh: '', maxKwh: '', minPrice: '', maxPrice: '' };
  it('accepts empty and valid ranges', () => {
    expect(validateFilterDraft(draft)).toEqual({});
    expect(validateFilterDraft({ ...draft, minKwh: '1', maxKwh: '5', minPrice: '2.5', maxPrice: '9' })).toEqual({});
  });
  it('rejects negatives, text and inverted ranges', () => {
    expect(validateFilterDraft({ ...draft, minKwh: '-1' }).minKwh).toBeDefined();
    expect(validateFilterDraft({ ...draft, maxPrice: 'cheap' }).maxPrice).toBeDefined();
    expect(validateFilterDraft({ ...draft, minKwh: '9', maxKwh: '2' }).minKwh).toMatch(/not be above/);
    expect(validateFilterDraft({ ...draft, minPrice: '9', maxPrice: '2' }).minPrice).toMatch(/not be above/);
  });
});

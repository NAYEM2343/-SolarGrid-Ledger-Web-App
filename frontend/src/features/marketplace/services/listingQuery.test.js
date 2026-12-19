import { DEFAULT_LISTING_FILTERS, queryListings } from './listingQuery.js';
import { SAMPLE_LISTINGS } from './sampleListings.js';

describe('queryListings', () => {
  it('returns every listing, newest first, by default', () => {
    const result = queryListings(SAMPLE_LISTINGS, DEFAULT_LISTING_FILTERS);
    expect(result).toHaveLength(SAMPLE_LISTINGS.length);
    expect(result[0].id).toBe('LS-2008');
  });

  it('filters by status and zone', () => {
    const result = queryListings(SAMPLE_LISTINGS, { ...DEFAULT_LISTING_FILTERS, status: 'open', zoneId: 'ZN-01' });
    expect(result.map((row) => row.id)).toEqual(['LS-2007']);
  });

  it('searches seller names case-insensitively', () => {
    const result = queryListings(SAMPLE_LISTINGS, { ...DEFAULT_LISTING_FILTERS, search: 'prosumer 03' });
    expect(result.every((row) => row.sellerName === 'Sample Prosumer 03')).toBe(true);
  });

  it('sorts by price ascending', () => {
    const prices = queryListings(SAMPLE_LISTINGS, { ...DEFAULT_LISTING_FILTERS, sort: 'price-asc' }).map((row) => row.pricePerKwh);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });
});

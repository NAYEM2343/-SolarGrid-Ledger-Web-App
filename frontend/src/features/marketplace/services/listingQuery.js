export const DEFAULT_LISTING_FILTERS = { search: '', zoneId: 'all', status: 'all', sort: 'recent' };

const SORTERS = {
  recent: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  'price-asc': (a, b) => a.pricePerKwh - b.pricePerKwh,
  'price-desc': (a, b) => b.pricePerKwh - a.pricePerKwh,
};

/** Local-only filtering for sample data. The real filtering moves to GET /api/listings. */
export function queryListings(listings, filters) {
  const search = filters.search.trim().toLowerCase();
  return listings
    .filter((listing) => (search ? listing.sellerName.toLowerCase().includes(search) : true))
    .filter((listing) => (filters.zoneId === 'all' ? true : listing.zoneId === filters.zoneId))
    .filter((listing) => (filters.status === 'all' ? true : listing.status === filters.status))
    .sort(SORTERS[filters.sort] ?? SORTERS.recent);
}

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'quantity_desc', label: 'Available kWh: most first' },
  { value: 'quantity_asc', label: 'Available kWh: least first' },
  { value: 'expiry_soonest', label: 'Expiring soonest' },
];

export const STATUS_OPTIONS = [
  { value: 'open', label: 'Available (open)' },
  { value: 'all', label: 'All statuses' },
  { value: 'filled', label: 'Filled' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'expired', label: 'Expired' },
];

const DEFAULTS = {
  zoneId: '', status: 'open', q: '', minKwh: '', maxKwh: '', minPrice: '', maxPrice: '', sort: 'newest',
};
const FILTER_KEYS = Object.keys(DEFAULTS);

const asNumber = (text) => (text.trim() === '' ? null : Number(text));

// Checks the draft before it is applied. The server validates again; this
// only saves a round trip and explains problems next to the field.
export function validateFilterDraft(draft) {
  const errors = {};
  const numeric = [
    ['minKwh', 'Minimum kWh'],
    ['maxKwh', 'Maximum kWh'],
    ['minPrice', 'Minimum price'],
    ['maxPrice', 'Maximum price'],
  ];
  for (const [key, label] of numeric) {
    const text = draft[key].trim();
    if (text === '') continue;
    if (!/^\d+(\.\d+)?$/.test(text)) errors[key] = `${label} must be a number of 0 or more.`;
  }
  const pairs = [['minKwh', 'maxKwh', 'Minimum kWh'], ['minPrice', 'maxPrice', 'Minimum price']];
  for (const [low, high, label] of pairs) {
    if (!errors[low] && !errors[high] && draft[low].trim() !== '' && draft[high].trim() !== '') {
      if (asNumber(draft[low]) > asNumber(draft[high])) errors[low] = `${label} must not be above the maximum.`;
    }
  }
  return errors;
}

// Filters live in the URL query string, so a filtered view survives a reload
// and can be shared. A missing "status" means the default view: open listings.
export function useListingFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => {
    const values = {};
    for (const key of FILTER_KEYS) values[key] = searchParams.get(key) ?? DEFAULTS[key];
    values.page = searchParams.get('page') ?? '1';
    return values;
  }, [searchParams]);

  // What the API receives: "all" means no status filter.
  const apiFilters = useMemo(
    () => ({ ...filters, status: filters.status === 'all' ? '' : filters.status }),
    [filters],
  );

  const applyFilters = useCallback(
    (patch) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(patch)) {
            if (value === '' || value === DEFAULTS[key]) next.delete(key);
            else next.set(key, value);
          }
          next.delete('page'); // a new filter always starts at page 1
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setPage = useCallback(
    (page) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (page <= 1) next.delete('page');
          else next.set('page', String(page));
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const resetFilters = useCallback(() => setSearchParams({}, { replace: true }), [setSearchParams]);

  const hasActiveFilters = FILTER_KEYS.some((key) => filters[key] !== DEFAULTS[key]);

  return { filters, apiFilters, applyFilters, setPage, resetFilters, hasActiveFilters };
}

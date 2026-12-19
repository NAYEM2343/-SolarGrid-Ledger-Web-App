import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const FILTER_KEYS = ['zoneId', 'from', 'to', 'status'];

export function validateFilters({ from, to }) {
  if (from && to && from > to) {
    return 'The "From" date must not be after the "To" date.';
  }
  return null;
}

// Filters live in the URL query string, so a filtered view survives a page
// reload and can be shared or bookmarked.
export function useDashboardFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const zoneId = searchParams.get('zoneId') ?? '';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';
  const status = searchParams.get('status') ?? '';

  const filters = useMemo(() => ({ zoneId, from, to, status }), [zoneId, from, to, status]);

  const setFilter = useCallback(
    (key, value) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (value) next.set(key, value);
          else next.delete(key);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const resetFilters = useCallback(() => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        FILTER_KEYS.forEach((key) => next.delete(key));
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  return {
    filters,
    setFilter,
    resetFilters,
    hasActiveFilters: FILTER_KEYS.some((key) => filters[key] !== ''),
    validationError: validateFilters(filters),
  };
}

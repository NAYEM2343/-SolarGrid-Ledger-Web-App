import { useCallback, useEffect, useState } from 'react';

export function useAnalyticsReport(fetcher, params) {
  const [state, setState] = useState({ status: 'loading', data: null, meta: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(params);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading', data: null, meta: null, error: null });
    fetcher(JSON.parse(key), { signal: controller.signal })
      .then(({ data, meta }) => setState({ status: 'success', data, meta, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ status: 'error', data: null, meta: null, error });
      });
    return () => controller.abort();
  }, [fetcher, key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}

import { useSearchParams } from 'react-router-dom';

export const VIEW_STATES = ['ready', 'loading', 'empty'];

/**
 * Preview-only view state read from the URL (?state=loading | empty).
 * Lets reviewers see loading and empty layouts before an API exists.
 * Task 04 replaces this with real request state (loading / error / empty / success).
 */
export default function useViewState() {
  const [params] = useSearchParams();
  const requested = params.get('state');
  return VIEW_STATES.includes(requested) ? requested : 'ready';
}

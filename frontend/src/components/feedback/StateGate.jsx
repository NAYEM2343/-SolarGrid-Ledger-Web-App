import EmptyState from './EmptyState.jsx';
import LoadingState from './LoadingState.jsx';

/**
 * Renders a loading skeleton, an empty state, or the children.
 * `state` is 'ready' | 'loading' | 'empty'; `isEmpty` covers filtered-to-nothing results.
 */
export default function StateGate({ state, isEmpty = false, label, rows, empty, children }) {
  if (state === 'loading') return <LoadingState label={label} rows={rows} />;
  if (state === 'empty' || isEmpty) return <EmptyState {...empty} />;
  return children;
}

import { Link, useLocation } from 'react-router-dom';
import useViewState from './useViewState.js';

const OPTIONS = [
  { value: 'ready', label: 'Sample data' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Empty' },
];

export default function ViewStateSwitcher() {
  const { pathname } = useLocation();
  const current = useViewState();
  return (
    <nav className="state-switcher" aria-label="Preview page state (demo only)">
      <span className="text-muted">Preview state:</span>
      {OPTIONS.map((option) => (
        <Link
          key={option.value}
          to={option.value === 'ready' ? pathname : `${pathname}?state=${option.value}`}
          aria-current={current === option.value ? 'true' : undefined}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

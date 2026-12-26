import { useState } from 'react';

const THEMES = [['day', 'Day'], ['night', 'Night']];

function normalizeTheme(value) {
  return value === 'night' ? 'night' : 'day';
}

export default function ThemeSwitch() {
  const [theme, setTheme] = useState(() => normalizeTheme(document.documentElement.dataset.theme));

  const choose = (next) => {
    const resolved = normalizeTheme(next);
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'night' ? '#162235' : '#ffcc1f');
    try {
      localStorage.setItem('sg-theme', resolved);
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
    setTheme(resolved);
  };

  return (
    <div className="theme-switch" role="group" aria-label="Color theme">
      {THEMES.map(([value, label]) => (
        <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}

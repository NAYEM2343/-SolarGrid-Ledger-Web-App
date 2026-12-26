import { useState } from 'react';

const THEMES = [['noon', 'Noon'], ['field', 'Field']];

export default function ThemeSwitch() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'noon');

  const choose = (next) => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('sg-theme', next);
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
    setTheme(next);
  };

  return (
    <div className="theme-switch" role="group" aria-label="Daylight theme">
      {THEMES.map(([value, label]) => (
        <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}

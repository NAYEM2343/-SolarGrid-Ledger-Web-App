import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemeSwitch from '../ThemeSwitch.jsx';

describe('ThemeSwitch', () => {
  let store;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
      clear: () => { store.clear(); },
    });
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('switches between Day and Night app themes and persists to localStorage', () => {
    render(<ThemeSwitch />);
    const dayBtn = screen.getByRole('button', { name: 'Day' });
    const nightBtn = screen.getByRole('button', { name: 'Night' });

    expect(dayBtn).toHaveAttribute('aria-pressed', 'true');
    expect(nightBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(nightBtn);

    expect(document.documentElement.dataset.theme).toBe('night');
    expect(store.get('sg-theme')).toBe('night');
    expect(dayBtn).toHaveAttribute('aria-pressed', 'false');
    expect(nightBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(dayBtn);

    expect(document.documentElement.dataset.theme).toBe('day');
    expect(store.get('sg-theme')).toBe('day');
    expect(dayBtn).toHaveAttribute('aria-pressed', 'true');
    expect(nightBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('maps legacy daylight theme names to Day', () => {
    document.documentElement.dataset.theme = 'field';
    render(<ThemeSwitch />);
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Night' })).toHaveAttribute('aria-pressed', 'false');
  });
});

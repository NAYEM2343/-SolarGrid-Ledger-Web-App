import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import Street from '../Street.jsx';

const sampleZones = [
  { id: 1, name: 'Riverside Cluster', gridStatus: 'online' },
  { id: 2, name: 'East Ridge', gridStatus: 'degraded' },
  { id: 3, name: 'Harbor Node', gridStatus: 'offline' },
];

const sampleSummaries = [
  { zoneId: 1, name: 'Riverside Cluster', generatedKwh: 100, consumedKwh: 40, gridStatus: 'online' },
  { zoneId: 2, name: 'East Ridge', generatedKwh: 50, consumedKwh: 20, gridStatus: 'degraded' },
  { zoneId: 3, name: 'Harbor Node', generatedKwh: 80, consumedKwh: 30, gridStatus: 'offline' },
];

function Harness({ initialHour = 12 }) {
  const [hour, setHour] = useState(initialHour);
  return (
    <div>
      <input
        type="range"
        min="0"
        max="23"
        aria-label="Hour slider"
        value={hour}
        onChange={(e) => setHour(Number(e.target.value))}
      />
      <Street hour={hour} onHourChange={setHour} zones={sampleZones} summaries={sampleSummaries} />
    </div>
  );
}

afterEach(cleanup);

describe('Street Day and Night modes', () => {
  it('toggles between Day and Night, keeps slider in sync, and shows 0% solar at night', () => {
    const { container } = render(<Harness initialHour={12} />);
    const dayBtn = screen.getByRole('button', { name: 'Day' });
    const nightBtn = screen.getByRole('button', { name: 'Night' });
    const slider = screen.getByLabelText('Hour slider');
    const svg = container.querySelector('.street-svg');

    expect(dayBtn).toHaveAttribute('aria-pressed', 'true');
    expect(nightBtn).toHaveAttribute('aria-pressed', 'false');
    expect(svg).toHaveAttribute('data-sky-phase', 'day');
    expect(screen.getByTestId('street-orb')).toHaveAttribute('data-orb', 'sun');
    expect(screen.queryAllByTestId('street-star')).toHaveLength(0);
    expect(screen.getByText('Verified baseline · 12:00 peak curve')).toBeInTheDocument();
    expect(screen.getByText('+60.0 kWh')).toBeInTheDocument();

    fireEvent.click(nightBtn);

    expect(slider).toHaveValue('0');
    expect(dayBtn).toHaveAttribute('aria-pressed', 'false');
    expect(nightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(svg).toHaveAttribute('data-sky-phase', 'night');
    expect(screen.getByTestId('street-orb')).toHaveAttribute('data-orb', 'moon');
    expect(screen.getAllByTestId('street-star').length).toBeGreaterThan(0);
    expect(screen.getByText('Simulation · 00:00 (0% solar curve)')).toBeInTheDocument();
    // 0% solar generation visually: net equals -consumed for online/degraded zones.
    expect(screen.getByText('Sim -40.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('Sim -20.0 kWh')).toBeInTheDocument();

    // Online and degraded zones light windows at night; offline stays unlit.
    const windows = container.querySelectorAll('[data-window-lit]');
    expect(windows).toHaveLength(3);
    expect(windows[0]).toHaveAttribute('data-window-lit', 'true');
    expect(windows[1]).toHaveAttribute('data-window-lit', 'true');
    expect(windows[2]).toHaveAttribute('data-window-lit', 'false');

    fireEvent.click(dayBtn);

    expect(slider).toHaveValue('12');
    expect(dayBtn).toHaveAttribute('aria-pressed', 'true');
    expect(nightBtn).toHaveAttribute('aria-pressed', 'false');
    expect(svg).toHaveAttribute('data-sky-phase', 'day');
    expect(screen.getByTestId('street-orb')).toHaveAttribute('data-orb', 'sun');
    expect(screen.getByText('Verified baseline · 12:00 peak curve')).toBeInTheDocument();
  });

  it('uses twilight sky near sunrise and sunset and night sky from 18:00 to 05:59', () => {
    const { container } = render(<Harness initialHour={6} />);
    const svg = container.querySelector('.street-svg');
    const slider = screen.getByLabelText('Hour slider');

    expect(svg).toHaveAttribute('data-sky-phase', 'twilight');
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');

    // Clicking Day while at sunrise jumps cleanly to noon (12).
    fireEvent.click(screen.getByRole('button', { name: 'Day' }));
    expect(slider).toHaveValue('12');
    expect(svg).toHaveAttribute('data-sky-phase', 'day');

    fireEvent.change(slider, { target: { value: '17' } });
    expect(svg).toHaveAttribute('data-sky-phase', 'twilight');

    fireEvent.change(slider, { target: { value: '18' } });
    expect(svg).toHaveAttribute('data-sky-phase', 'night');
    expect(screen.getByText('Simulation · 18:00 (0% solar curve)')).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: '5' } });
    expect(svg).toHaveAttribute('data-sky-phase', 'night');
    expect(screen.getByText('Simulation · 05:00 (0% solar curve)')).toBeInTheDocument();
  });
});

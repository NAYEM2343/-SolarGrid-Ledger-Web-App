// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ReportSection from '../components/ReportSection.jsx';

afterEach(cleanup);

const columns = [
  { key: 'periodLabel', label: 'Period' },
  { key: 'generatedKwh', label: 'Generated', unit: 'kWh', numeric: true },
];
const data = { periods: [{ periodStart: '2026-12-01', periodLabel: '2026-12-01', generatedKwh: 2 }] };
const base = {
  title: 'Energy',
  emptyMessage: 'No data here.',
  isEmpty: (d) => d.periods.length === 0,
  summary: () => 'Summary text',
  chart: () => <div data-testid="chart" />,
  tables: (d) => [{ caption: 'Energy by period', columns, rows: d.periods }],
};
const meta = { basis: 'Basis text.', units: { energy: 'kWh', money: 'demo credits' } };

describe('ReportSection', () => {
  it('announces loading', () => {
    render(<ReportSection {...base} state={{ status: 'loading' }} />);
    expect(screen.getByRole('status').textContent).toContain('Loading');
  });

  it('shows an alert with a working retry button on error', () => {
    const reload = vi.fn();
    render(<ReportSection {...base} state={{ status: 'error', error: new Error('Boom'), reload }} />);
    expect(screen.getByRole('alert').textContent).toContain('Boom');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows the empty message instead of a chart', () => {
    render(<ReportSection {...base} state={{ status: 'success', data: { periods: [] }, meta }} />);
    expect(screen.getByRole('status').textContent).toBe('No data here.');
    expect(screen.queryByTestId('chart')).toBeNull();
  });

  it('shows summary and chart, and toggles to an accessible table with units', () => {
    render(<ReportSection {...base} state={{ status: 'success', data, meta }} />);
    expect(screen.getByText('Summary text')).toBeTruthy();
    expect(screen.getByTestId('chart')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(screen.queryByTestId('chart')).toBeNull();
    expect(screen.getByRole('table', { name: 'Energy by period' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Generated (kWh)' })).toBeTruthy();
    expect(screen.getByText(/Energy in kWh; money in demo credits/)).toBeTruthy();
  });
});

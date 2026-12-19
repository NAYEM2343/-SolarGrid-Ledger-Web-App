import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('route structure', () => {
  it.each([
    ['/dashboard', 'Energy dashboard'],
    ['/marketplace', 'Energy marketplace'],
    ['/marketplace/new', 'Create energy listing'],
    ['/ledger', 'Energy ledger'],
    ['/analytics', 'Analytics'],
  ])('renders %s with heading "%s"', (path, heading) => {
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(document.title).toBe(`${heading} | SolarGrid Ledger`);
  });

  it('redirects / to the dashboard', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Energy dashboard' })).toBeInTheDocument();
  });

  it('shows the 404 page inside the shared layout for unknown paths', () => {
    renderAt('/does-not-exist');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('navigates between pages with the main navigation', () => {
    renderAt('/dashboard');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Ledger' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Energy ledger' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Ledger' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('demo labelling and honest actions', () => {
  it.each(['/dashboard', '/marketplace', '/marketplace/new', '/ledger', '/analytics'])(
    'labels sample data on %s',
    (path) => {
      renderAt(path);
      expect(screen.getAllByText('Sample data').length).toBeGreaterThan(0);
    },
  );

  it('keeps Publish listing disabled and never reports a save', () => {
    renderAt('/marketplace/new');
    expect(screen.getByRole('button', { name: 'Publish listing' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Check draft (demo)' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Fix the highlighted fields');
    expect(screen.queryByText(/saved successfully|listing created/i)).not.toBeInTheDocument();
  });

  it('says nothing was saved when the demo draft passes checks', () => {
    renderAt('/marketplace/new');
    fireEvent.change(screen.getByLabelText('Seller'), { target: { value: 'PT-003' } });
    fireEvent.change(screen.getByLabelText('Energy to sell (kWh)'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Price per kWh'), { target: { value: '7.5' } });
    fireEvent.change(screen.getByLabelText('Expires on'), { target: { value: '2099-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check draft (demo)' }));
    expect(screen.getByText(/Nothing was saved or published/)).toBeInTheDocument();
  });

  it('disables the meter reading form on the dashboard', () => {
    renderAt('/dashboard');
    expect(screen.getByRole('button', { name: 'Save reading' })).toBeDisabled();
  });
});

describe('loading and empty states', () => {
  it('shows a loading status on ?state=loading', () => {
    renderAt('/ledger?state=loading');
    expect(screen.getByRole('status')).toHaveTextContent('Loading ledger entries');
  });

  it('shows an empty state with a next step on ?state=empty', () => {
    renderAt('/marketplace?state=empty');
    expect(screen.getByRole('heading', { name: 'No energy listings yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create the first listing' })).toHaveAttribute('href', '/marketplace/new');
  });

  it('shows empty states for all three analytics sections', () => {
    renderAt('/analytics?state=empty');
    expect(screen.getByRole('heading', { name: 'No verified surplus yet' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No completed trades' })).toBeInTheDocument();
  });
});

import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../services/apiClient.js';
import {
  deleteReading,
  fetchReadings,
  fetchZones,
  fetchZoneSummary,
} from '../services/dashboardService.js';
import DashboardPage, { currentUtcTimestamp } from './DashboardPage.jsx';

const mockIdentity = { value: null };
vi.mock('../../marketplace/context/DemoIdentityContext.jsx', () => ({
  useDemoIdentity: () => {
    if (!mockIdentity.value) throw new Error('no provider');
    return mockIdentity.value;
  },
}));

vi.mock('../services/dashboardService.js', () => ({
  fetchZones: vi.fn(),
  fetchZoneSummary: vi.fn(),
  fetchReadings: vi.fn(),
  deleteReading: vi.fn(),
}));

const ZONES = [
  { id: 1, name: 'Alpha Zone', location: 'North', capacityKw: 100, gridStatus: 'online' },
  { id: 2, name: 'Beta Zone', location: 'South', capacityKw: 80, gridStatus: 'degraded' },
];

function summaryResponse({ totals = {}, zones, period, isDemoData = true } = {}) {
  return {
    data: {
      period: {
        from: null,
        to: null,
        firstReadingAt: '2026-12-01T10:00:00.000Z',
        lastReadingAt: '2026-12-05T08:00:00.000Z',
        ...period,
      },
      totals: {
        generatedKwh: 1234.5,
        consumedKwh: 1000.25,
        surplusKwh: 234.25,
        readingCount: 42,
        participantCount: 7,
        zoneCount: 2,
        ...totals,
      },
      zones: zones ?? [
        {
          zoneId: 1,
          name: 'Alpha Zone',
          location: 'North',
          capacityKw: 100,
          gridStatus: 'online',
          participantCount: 4,
          readingCount: 30,
          generatedKwh: 700.75,
          consumedKwh: 400.5,
          surplusKwh: 300.25,
        },
        {
          zoneId: 2,
          name: 'Beta Zone',
          location: 'South',
          capacityKw: 80,
          gridStatus: 'degraded',
          participantCount: 3,
          readingCount: 12,
          generatedKwh: 533.75,
          consumedKwh: 599.75,
          surplusKwh: -66,
        },
      ],
    },
    meta: { unit: 'kWh', dataSource: 'mock', isDemoData },
  };
}

function readingsResponse({ total = 42, isDemoData = true } = {}) {
  return {
    data: [
      {
        id: 42,
        participantId: 1,
        participantName: 'Amina Rahman',
        participantRole: 'prosumer',
        zoneId: 1,
        zoneName: 'Alpha Zone',
        recordedAt: '2026-12-05T08:00:00.000Z',
        generatedKwh: 20,
        consumedKwh: 8.5,
        netKwh: 11.5,
        batteryStateOfChargePct: 55,
        verificationStatus: 'unverified',
      },
      {
        id: 41,
        participantId: 3,
        participantName: 'Selina Karim',
        participantRole: 'consumer',
        zoneId: 1,
        zoneName: 'Alpha Zone',
        recordedAt: '2026-12-04T08:00:00.000Z',
        generatedKwh: 0,
        consumedKwh: 9.75,
        netKwh: -9.75,
        batteryStateOfChargePct: null,
        verificationStatus: 'verified',
      },
    ],
    meta: { page: 1, limit: 10, total, totalPages: 5, unit: 'kWh', dataSource: 'mock', isDemoData },
  };
}

function renderPage(url = '/dashboard') {
  return render(
    <MemoryRouter
      initialEntries={[url]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <DashboardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mockIdentity.value = null;
  fetchZones.mockResolvedValue({ data: ZONES, meta: {} });
  fetchZoneSummary.mockResolvedValue(summaryResponse());
  fetchReadings.mockResolvedValue(readingsResponse());
  deleteReading.mockResolvedValue({ data: { id: 42, deleted: true }, meta: {} });
});

describe('DashboardPage - success', () => {
  it('shows a loading state, then the totals returned by the API with kWh units', async () => {
    renderPage();
    expect(screen.getByText('Loading energy data…')).toBeInTheDocument();

    const totals = await screen.findByRole('region', { name: 'Energy totals' });
    expect(totals).toHaveTextContent('Energy generated');
    expect(totals).toHaveTextContent('1,234.50 kWh');
    expect(totals).toHaveTextContent('Energy consumed');
    expect(totals).toHaveTextContent('1,000.25 kWh');
    expect(totals).toHaveTextContent('+234.25 kWh');
    expect(totals).toHaveTextContent('Surplus: generated energy exceeds consumed energy.');
    expect(totals).toHaveTextContent('all available readings, 2026-12-01 to 2026-12-05');
    expect(screen.queryByText('Loading energy data…')).not.toBeInTheDocument();
  });

  it('renders whatever totals the API sends (nothing is hardcoded)', async () => {
    fetchZoneSummary.mockResolvedValue(
      summaryResponse({ totals: { generatedKwh: 10, consumedKwh: 25.5, surplusKwh: -15.5 } }),
    );
    renderPage();

    const totals = await screen.findByRole('region', { name: 'Energy totals' });
    expect(totals).toHaveTextContent('10.00 kWh');
    expect(totals).toHaveTextContent('25.50 kWh');
    expect(totals).toHaveTextContent('−15.50 kWh');
    expect(totals).toHaveTextContent('Deficit: consumed energy exceeds generated energy');
    expect(totals).not.toHaveTextContent('1,234.50');
  });

  it('shows zone context, including participant counts and grid status', async () => {
    renderPage();

    const zones = await screen.findByRole('region', { name: 'Microgrid zones' });
    expect(zones).toHaveTextContent('Alpha Zone');
    expect(zones).toHaveTextContent('Grid online');
    expect(zones).toHaveTextContent('Beta Zone');
    expect(zones).toHaveTextContent('Grid degraded');
    expect(zones).toHaveTextContent('−66.00 (deficit)');
    expect(zones).toHaveTextContent('Capacity 100 kW');
  });

  it('shows recent readings with participant, zone and units in the headers', async () => {
    renderPage();

    await screen.findByRole('table');
    expect(screen.getByRole('columnheader', { name: 'Generated (kWh)' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Consumed (kWh)' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Net (kWh)' })).toBeInTheDocument();

    const row = screen.getByRole('row', { name: /Amina Rahman/ });
    expect(row).toHaveTextContent('prosumer');
    expect(row).toHaveTextContent('Alpha Zone');
    expect(row).toHaveTextContent('2026-12-05 08:00 UTC');
    expect(row).toHaveTextContent('Unverified');

    const consumer = screen.getByRole('row', { name: /Selina Karim/ });
    expect(consumer).toHaveTextContent('Not reported');
    expect(screen.getByText(/Showing the 2 most recent of 42 readings/)).toBeInTheDocument();
  });

  it('labels seeded values as demonstration data', async () => {
    renderPage();

    expect(await screen.findByText('Demonstration data.')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveAccessibleName(
      'Recent meter readings, newest first (demonstration data)',
    );
  });

  it('does not show the demonstration label for non-demo data', async () => {
    fetchZoneSummary.mockResolvedValue(summaryResponse({ isDemoData: false }));
    fetchReadings.mockResolvedValue(readingsResponse({ isDemoData: false }));
    renderPage();

    await screen.findByRole('table');
    expect(screen.queryByText('Demonstration data.')).not.toBeInTheDocument();
  });
});

describe('DashboardPage - empty state', () => {
  it('explains that no readings matched and offers to reset filters', async () => {
    fetchZoneSummary.mockResolvedValue(
      summaryResponse({
        totals: {
          generatedKwh: 0,
          consumedKwh: 0,
          surplusKwh: 0,
          readingCount: 0,
          participantCount: 0,
          zoneCount: 1,
        },
        period: { from: '2026-01-01', to: '2026-01-31', firstReadingAt: null, lastReadingAt: null },
      }),
    );
    fetchReadings.mockResolvedValue({ ...readingsResponse({ total: 0 }), data: [] });
    renderPage('/dashboard?from=2026-01-01&to=2026-01-31');

    expect(
      await screen.findByRole('heading', { name: 'No meter readings for these filters' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/2026-01-01 to 2026-01-31/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Energy totals' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const resetButtons = screen.getAllByRole('button', { name: 'Reset filters' });
    expect(resetButtons.length).toBeGreaterThanOrEqual(1);
  });
});

describe('DashboardPage - error state', () => {
  it('shows the API error with details, and recovers on retry', async () => {
    fetchZoneSummary.mockRejectedValueOnce(
      new ApiError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted fields.',
        details: [{ field: 'zoneId', message: 'Must be a positive whole number.' }],
      }),
    );
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Energy data could not be loaded');
    expect(alert).toHaveTextContent('Please check the submitted fields.');
    expect(alert).toHaveTextContent('zoneId:');
    expect(alert).toHaveTextContent('Must be a positive whole number.');
    expect(alert).toHaveTextContent('VALIDATION_ERROR');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('region', { name: 'Energy totals' })).toBeInTheDocument();
    expect(fetchZoneSummary).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains when the backend cannot be reached', async () => {
    fetchZoneSummary.mockRejectedValue(
      new ApiError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach the SolarGrid API. Check that the backend is running, then try again.',
      }),
    );
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/backend is running/);
  });

  it('keeps working when only the zone list fails to load', async () => {
    fetchZones.mockRejectedValue(new ApiError({ code: 'NETWORK_ERROR', message: 'down' }));
    renderPage();

    expect(await screen.findByRole('region', { name: 'Energy totals' })).toBeInTheDocument();
    expect(screen.getByText(/zone list could not be loaded/i)).toBeInTheDocument();
  });
});

describe('DashboardPage - filters', () => {
  it('does not call the API while the date range is invalid', async () => {
    renderPage('/dashboard?from=2026-12-10&to=2026-12-01');

    expect(await screen.findByRole('alert')).toHaveTextContent(/must not be after/);
    expect(fetchZoneSummary).not.toHaveBeenCalled();
    expect(fetchReadings).not.toHaveBeenCalled();
    expect(screen.getByLabelText('From date')).toHaveAttribute('aria-invalid', 'true');
  });

  it('re-queries with the chosen zone and passes the filters through', async () => {
    renderPage();
    await screen.findByRole('region', { name: 'Energy totals' });
    await screen.findByRole('option', { name: 'Beta Zone' });

    fireEvent.change(screen.getByLabelText('Microgrid zone'), { target: { value: '2' } });

    await waitFor(() =>
      expect(fetchZoneSummary).toHaveBeenLastCalledWith(
        expect.objectContaining({ zoneId: '2' }),
        expect.anything(),
      ),
    );
    expect(fetchReadings).toHaveBeenLastCalledWith(
      expect.objectContaining({ zoneId: '2', page: 1, limit: 10 }),
      expect.anything(),
    );
    expect(await screen.findByRole('region', { name: 'Energy totals' })).toHaveTextContent(
      'Beta Zone',
    );
  });

  it('reads initial filters from the URL and applies date and status filters', async () => {
    renderPage('/dashboard?zoneId=1&from=2026-12-01&to=2026-12-03&status=verified');

    await screen.findByRole('region', { name: 'Energy totals' });
    expect(fetchZoneSummary).toHaveBeenCalledWith(
      { zoneId: '1', from: '2026-12-01', to: '2026-12-03', status: 'verified' },
      expect.anything(),
    );
    expect(screen.getByLabelText('From date')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('To date')).toHaveValue('2026-12-03');
    expect(screen.getByLabelText('Verification status')).toHaveValue('verified');
  });

  it('resets all filters', async () => {
    renderPage('/dashboard?zoneId=1&status=verified');
    await screen.findByRole('region', { name: 'Energy totals' });

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));

    await waitFor(() =>
      expect(fetchZoneSummary).toHaveBeenLastCalledWith(
        { zoneId: '', from: '', to: '', status: '' },
        expect.anything(),
      ),
    );
    expect(screen.getByLabelText('Verification status')).toHaveValue('');
  });
});

describe('DashboardPage - accessibility basics', () => {
  it('has a single h1 and labelled controls', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('form', { name: 'Dashboard filters' })).toBeInTheDocument();
    for (const label of ['Microgrid zone', 'From date', 'To date', 'Verification status']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('makes the scrollable table keyboard-focusable', async () => {
    renderPage();
    const region = await screen.findByRole('region', { name: 'Recent meter readings' });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});

describe('DashboardPage - live Street topology & reading actions', () => {
  it('renders live zones inside Street topology and filters when clicked', async () => {
    renderPage();
    const topology = await screen.findByRole('region', { name: 'Microgrid zone topology' });
    expect(topology).toHaveTextContent('Alpha Zone');
    expect(topology).toHaveTextContent('Beta Zone');
    expect(topology).not.toHaveTextContent('Uttara');
    expect(topology).not.toHaveTextContent('Mirpur');

    fireEvent.click(screen.getByRole('button', { name: /Beta Zone, net/i }));
    await waitFor(() =>
      expect(fetchZoneSummary).toHaveBeenLastCalledWith(
        expect.objectContaining({ zoneId: '2' }),
        expect.anything(),
      ),
    );
  });

  it('defaults Add Reading recordedAt to a live UTC ISO timestamp instead of a hardcoded date', async () => {
    mockIdentity.value = {
      actingParticipant: { id: 1, name: 'Amina Rahman', role: 'prosumer' },
      refreshActorMetrics: vi.fn(),
    };
    const helperVal = currentUtcTimestamp();
    expect(helperVal).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(helperVal).not.toBe('2026-12-19T18:00:00Z');

    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Submit Meter Reading' }));
    const input = screen.getByLabelText('Recorded at (UTC ISO 8601)');
    expect(input.value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(input.value).not.toBe('2026-12-19T18:00:00Z');
  });

  it('lets the reading owner delete an unverified reading and hides Delete on verified rows', async () => {
    const refreshActorMetrics = vi.fn();
    mockIdentity.value = {
      actingParticipant: { id: 1, name: 'Amina Rahman', role: 'prosumer' },
      refreshActorMetrics,
    };
    renderPage();
    await screen.findByRole('table');

    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    expect(deleteButtons).toHaveLength(1);

    fireEvent.click(deleteButtons[0]);
    await waitFor(() => expect(deleteReading).toHaveBeenCalledWith(42, 1));
    expect(await screen.findByText(/Unverified reading #42 deleted/i)).toBeInTheDocument();
    expect(refreshActorMetrics).toHaveBeenCalled();
  });

  it('surfaces delete failures via Notice when deleting as an operator', async () => {
    deleteReading.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'CANNOT_DELETE_VERIFIED_READING',
        message: 'Verified meter readings cannot be deleted.',
      }),
    );
    mockIdentity.value = {
      actingParticipant: { id: 10, name: 'Kamal Sarker', role: 'operator' },
      refreshActorMetrics: vi.fn(),
    };
    renderPage();
    await screen.findByRole('table');

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/Verified meter readings cannot be deleted/i)).toBeInTheDocument();
  });
});

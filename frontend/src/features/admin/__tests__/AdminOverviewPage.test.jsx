import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminOverviewPage from '../AdminOverviewPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      adminOverview: vi.fn(),
      zoneSummary: vi.fn(),
      simulatorStatus: vi.fn(),
      simulatorStart: vi.fn(),
      simulatorStop: vi.fn(),
      simulatorTick: vi.fn(),
    },
  };
});

describe('AdminOverviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.adminOverview.mockResolvedValue({
      pendingVerifications: 4,
      totalZones: 3,
      onlineZones: 2,
      totalParticipants: 10,
      activeParticipants: 9,
      openListings: 5,
      completedTrades: 4,
      reversedTrades: 0,
      totalVerifiedSurplusKwh: 120.5,
    });
    api.zoneSummary.mockResolvedValue({
      zones: [{ zoneId: 1, name: 'Riverside Cluster', generatedKwh: 100, consumedKwh: 40, gridStatus: 'online' }],
    });
    api.simulatorStatus.mockResolvedValue({
      running: false,
      intervalSec: 15,
      weather: 'sunny',
      solarHour: 12,
      autoAdvanceHour: true,
      maxTicks: 60,
      ticksCompleted: 0,
      totalReadingsGenerated: 0,
      lastTickAt: null,
      recentEvents: [],
    });
  });

  it('renders grouped KPIs and auto-telemetry simulator panel in paused state', async () => {
    renderWithSession(<AdminOverviewPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByText('Virtual Smart-Meter Auto-Telemetry (Simulation)')).toBeInTheDocument();
    expect(screen.getByText('PAUSED')).toBeInTheDocument();
    expect(screen.getByText('Grid Health')).toBeInTheDocument();
    expect(screen.getByText('Audit')).toBeInTheDocument();
    expect(screen.getByText(/preserve verified-surplus integrity/i)).toBeInTheDocument();
  });

  it('starts and stops auto-telemetry cleanly through the simulator API', async () => {
    api.simulatorStart.mockResolvedValue({
      running: true,
      intervalSec: 10,
      weather: 'partly_cloudy',
      solarHour: 13,
      autoAdvanceHour: true,
      maxTicks: 60,
      ticksCompleted: 1,
      totalReadingsGenerated: 9,
      lastTickAt: '2026-12-26T10:00:00.000Z',
      recentEvents: [{ tickAt: '2026-12-26T10:00:00.000Z', solarHour: 12, weather: 'partly_cloudy', createdCount: 9 }],
    });
    api.simulatorStop.mockResolvedValue({
      running: false,
      intervalSec: 10,
      weather: 'partly_cloudy',
      solarHour: 13,
      autoAdvanceHour: true,
      maxTicks: 60,
      ticksCompleted: 1,
      totalReadingsGenerated: 9,
      lastTickAt: '2026-12-26T10:00:00.000Z',
      recentEvents: [],
    });

    renderWithSession(<AdminOverviewPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    await screen.findByRole('button', { name: /Start Auto-Telemetry/i });

    fireEvent.change(screen.getByLabelText(/Simulated weather/i), { target: { value: 'partly_cloudy' } });
    fireEvent.change(screen.getByLabelText(/Auto-telemetry interval/i), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /Start Auto-Telemetry/i }));

    await waitFor(() =>
      expect(api.simulatorStart).toHaveBeenCalledWith(
        {
          intervalSec: 10,
          weather: 'partly_cloudy',
          solarHour: 12,
          autoAdvanceHour: true,
          runImmediately: true,
        },
        10,
      ),
    );
    expect(await screen.findByText('AUTO-TELEMETRY RUNNING')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Stop Auto-Telemetry/i }));
    await waitFor(() => expect(api.simulatorStop).toHaveBeenCalledWith(10));
    expect(await screen.findByText('PAUSED')).toBeInTheDocument();
  });

  it('triggers a single immediate grid tick and reports created readings', async () => {
    api.simulatorTick.mockResolvedValue({
      solarHour: 12,
      weather: 'sunny',
      createdCount: 9,
      skippedCount: 0,
      nextSolarHour: 13,
    });

    renderWithSession(<AdminOverviewPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    await screen.findByRole('button', { name: /Generate 1 Grid Tick Now/i });

    fireEvent.click(screen.getByRole('button', { name: /Generate 1 Grid Tick Now/i }));
    await waitFor(() =>
      expect(api.simulatorTick).toHaveBeenCalledWith({ weather: 'sunny', solarHour: 12 }, 10),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Generated 9 unverified readings for 12:00');
  });
});

import { screen } from '@testing-library/react';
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
      activeSmartMeters: 8,
      openMaintenanceLogs: 2,
      openDisputes: 1,
      issuedCertificates: 3,
    });
    api.zoneSummary.mockResolvedValue({
      zones: [{ zoneId: 1, name: 'Riverside Cluster', generatedKwh: 100, consumedKwh: 40, gridStatus: 'online' }],
    });
    api.simulatorStatus.mockResolvedValue({
      running: true,
      lastTickAt: '2026-12-26T10:00:00.000Z',
      ticksCompleted: 3,
      totalReadingsGenerated: 27,
      currentSolarHour: 14,
      weather: 'sunny',
    });
  });

  it('renders grouped KPIs, live meter feed status, and no manual simulator controls', async () => {
    renderWithSession(<AdminOverviewPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByText('Smart-Meter Feed · Live')).toBeInTheDocument();
    expect(screen.getByText(/Last synced:/i)).toBeInTheDocument();
    expect(screen.getByText('Grid Health')).toBeInTheDocument();
    expect(screen.getByText('Audit')).toBeInTheDocument();
    expect(screen.getByText('Active Smart Meters')).toBeInTheDocument();

    expect(screen.queryByText(/Virtual Smart-Meter Auto-Telemetry/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start Auto-Telemetry/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Generate 1 Grid Tick Now/i })).not.toBeInTheDocument();
  });
});

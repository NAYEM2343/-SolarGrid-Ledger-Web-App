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
      zoneInterconnections: vi.fn(),
      zoneEnergyBalance: vi.fn(),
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
    api.zoneInterconnections.mockResolvedValue([
      { id: 'mirpur-dhanmondi', label: 'Mirpur ↔ Dhanmondi', enabled: false, capacityKw: 25, lossRate: 0.03 },
    ]);
    api.zoneEnergyBalance.mockImplementation(async (id) => ({
      zoneId: id,
      name: `Zone ${id}`,
      location: 'Dhaka',
      gridStatus: 'online',
      supportsIslanding: true,
      distributionCapacityKw: 100,
      installedSolarKw: 12,
      batteryCapacityKwh: 27,
      gridImportLimitKw: 200,
      gridExportLimitKw: 120,
      distributionLossRate: 0.04,
      averageBatterySocPct: 60,
      estimatedStoredEnergyKwh: 16.2,
      energyBalance: {
        generationKwh: 10,
        demandKwh: 6,
        servedConsumptionKwh: 6,
        unmetDemandKwh: 0,
        batteryChargeKwh: 2,
        batteryDischargeKwh: 0,
        gridImportKwh: 0,
        gridExportKwh: 1.76,
        lossesKwh: 0.24,
        curtailedKwh: 0,
        balanceResidualKwh: 0,
        isBalanced: true,
      },
    }));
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

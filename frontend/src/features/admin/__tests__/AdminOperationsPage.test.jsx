import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminOperationsPage from '../AdminOperationsPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      meters: vi.fn(),
      meterModels: vi.fn(),
      updateMeterStatus: vi.fn(),
      tariffs: vi.fn(),
      updateTariff: vi.fn(),
      maintenanceLogs: vi.fn(),
      createMaintenanceLog: vi.fn(),
      resolveMaintenanceLog: vi.fn(),
      certificates: vi.fn(),
      certificateSummary: vi.fn(),
      issueCertificate: vi.fn(),
    },
  };
});

describe('AdminOperationsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.meters.mockResolvedValue([
      { id: 1, participantId: 1, participantName: 'Amina Rahman', participantRole: 'prosumer', zoneName: 'Riverside Cluster', serialNumber: 'SM-RIV-001', inverterModel: 'SunGrow SG5K', ratedCapacityKw: 5, meterStatus: 'active' },
    ]);
    api.meterModels.mockResolvedValue(['Fronius Primo 6.0', 'SunGrow SG5K']);
    api.tariffs.mockResolvedValue([
      { id: 1, zoneId: 1, zoneName: 'Riverside Cluster', planName: 'Riverside Community TOU', minPricePerKwh: 1, maxPricePerKwh: 100, utilityFeedInRate: 5.5, co2FactorKgPerKwh: 0.45, isActive: true },
    ]);
    api.maintenanceLogs.mockResolvedValue([
      { id: 3, zoneName: 'Lakeside Cluster', meterSerial: null, eventType: 'DEGRADATION', severity: 'medium', notes: 'Voltage sag', startedAt: '2026-12-14T10:30:00.000Z', resolvedAt: null },
    ]);
    api.certificates.mockResolvedValue([
      { id: 1, certificateCode: 'SG-CO2-202612-001', participantName: 'Amina Rahman', zoneName: 'Riverside Cluster', periodStart: '2026-11-21T00:00:00.000Z', periodEnd: '2026-12-15T23:59:59.999Z', verifiedGeneratedKwh: 700, co2FactorKgPerKwh: 0.45, co2OffsetKg: 315, issuedAt: '2026-12-16T10:00:00.000Z' },
    ]);
    api.certificateSummary.mockResolvedValue([
      { zoneId: 1, zoneName: 'Riverside Cluster', certificateCount: 1, verifiedGeneratedKwh: 700, co2OffsetKg: 315 },
    ]);
  });

  it('populates DISTINCT inverter models and switches tabs cleanly across tariffs, logs, and certificates', async () => {
    renderWithSession(<AdminOperationsPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByText('SM-RIV-001')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Fronius Primo 6.0' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Maintenance Logs' }));
    expect(await screen.findByText('Voltage sag')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tariff Plans' }));
    expect(await screen.findByText('Riverside Community TOU')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Carbon Certificates' }));
    expect(await screen.findByText('SG-CO2-202612-001')).toBeInTheDocument();

    api.issueCertificate.mockResolvedValue({ certificateCode: 'SG-CO2-202612-004', co2OffsetKg: 120.5 });
    fireEvent.click(screen.getByRole('button', { name: 'Issue Certificate' }));
    await waitFor(() => expect(api.issueCertificate).toHaveBeenCalled());
    expect(await screen.findByRole('status')).toHaveTextContent('SG-CO2-202612-004');
  });
});

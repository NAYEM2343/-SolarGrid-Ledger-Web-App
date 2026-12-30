import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UserDashboardPage from '../UserDashboardPage.jsx';
import { api, fetchAllParticipantReadings } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    fetchAllParticipantReadings: vi.fn(),
    api: {
      ...actual.api,
      zoneSummary: vi.fn(),
      zoneEnergyBalance: vi.fn(),
      readings: vi.fn(),
      createReading: vi.fn(),
      deleteReading: vi.fn(),
      simulatorStatus: vi.fn(),
    },
  };
});

describe('UserDashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.simulatorStatus.mockResolvedValue({
      running: true,
      lastTickAt: '2026-12-26T10:00:00.000Z',
    });
    api.zoneSummary.mockResolvedValue({
      zones: [{ zoneId: 1, name: 'Riverside Cluster', generatedKwh: 100, consumedKwh: 60, gridStatus: 'online' }],
    });
    api.zoneEnergyBalance.mockResolvedValue(null);
    fetchAllParticipantReadings.mockResolvedValue([
      { id: 1, participantId: 1, recordedAt: '2026-12-15T18:00:00Z', generatedKwh: 30, consumedKwh: 10, batteryStateOfChargePct: 80, verificationStatus: 'verified' },
    ]);
    api.readings.mockResolvedValue({
      data: [
        { id: 2, participantId: 1, recordedAt: '2026-12-16T18:00:00Z', generatedKwh: 20, consumedKwh: 8, batteryStateOfChargePct: null, verificationStatus: 'unverified' },
        { id: 1, participantId: 1, recordedAt: '2026-12-15T18:00:00Z', generatedKwh: 30, consumedKwh: 10, batteryStateOfChargePct: 80, verificationStatus: 'verified' },
      ],
      meta: { page: 1, totalPages: 1, total: 2 },
    });
  });

  it('renders verified-only KPIs and subtle auto-syncing meter indicator without manual simulator buttons', async () => {
    renderWithSession(<UserDashboardPage />, { session: { actor: mockParticipants[0] } });
    expect(await screen.findByText('30.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('10.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('20.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('18.6 kg')).toBeInTheDocument();
    expect(await screen.findByText('Smart Meter · Auto-Syncing')).toBeInTheDocument();

    expect(screen.queryByText('Smart Meter Mode')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Auto-Generate 1 Reading/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Auto-Stream My Meter/i })).not.toBeInTheDocument();
  });

  it('shows submission loading state and surfaces API failure cleanly', async () => {
    let rejectFn;
    api.createReading.mockImplementation(() => new Promise((_res, rej) => { rejectFn = rej; }));
    renderWithSession(<UserDashboardPage />, { session: { actor: mockParticipants[0] } });
    await screen.findByText('30.0 kWh');

    fireEvent.change(screen.getByLabelText(/Generated \(kWh\)/i), { target: { value: '12.5' } });
    fireEvent.change(screen.getByLabelText(/Consumed \(kWh\)/i), { target: { value: '5.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Reading' }));

    expect(await screen.findByRole('button', { name: 'Submitting…' })).toBeDisabled();
    rejectFn(new Error('Duplicate reading time for this participant.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Duplicate reading time for this participant.');
  });

  it('locks generation input to 0 for consumer accounts', async () => {
    renderWithSession(<UserDashboardPage />, { session: { actor: mockParticipants[1] } });
    await screen.findByText('Submit Meter Reading');
    const genInput = screen.getByLabelText(/Generated \(kWh\)/i);
    expect(genInput).toBeDisabled();
    expect(genInput).toHaveValue(0);
    await waitFor(() => expect(api.readings).toHaveBeenCalled());
  });
});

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
      readings: vi.fn(),
      createReading: vi.fn(),
      deleteReading: vi.fn(),
      simulatorStatus: vi.fn(),
      simulatorGenerateSelf: vi.fn(),
    },
  };
});

describe('UserDashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.simulatorStatus.mockResolvedValue({ running: false });
    api.simulatorGenerateSelf.mockResolvedValue({
      reading: {
        id: 99,
        participantId: 1,
        recordedAt: '2026-12-26T10:00:00.000Z',
        generatedKwh: 5.125,
        consumedKwh: 1.4,
        batteryStateOfChargePct: 68.5,
        verificationStatus: 'unverified',
      },
      simulation: { solarHour: 12, weather: 'sunny', gridStatus: 'online', isSimulation: true },
    });
    api.zoneSummary.mockResolvedValue({
      zones: [{ zoneId: 1, name: 'Riverside Cluster', generatedKwh: 100, consumedKwh: 60, gridStatus: 'online' }],
    });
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

  it('renders verified-only KPIs and marks solar simulator as simulation', async () => {
    renderWithSession(<UserDashboardPage />, { session: { actor: mockParticipants[0] } });
    expect(await screen.findByText('30.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('10.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('20.0 kWh')).toBeInTheDocument();
    expect(screen.getByText('13.5 kg')).toBeInTheDocument();
    expect(screen.getByText('Simulation')).toBeInTheDocument();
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

  it('auto-generates a smart-meter reading using solar hour and weather and displays pending verification badge', async () => {
    api.simulatorStatus.mockResolvedValue({ running: true });
    renderWithSession(<UserDashboardPage />, { session: { actor: mockParticipants[0] } });
    expect(await screen.findByText('Grid Telemetry Live')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Smart meter weather/i), { target: { value: 'overcast' } });
    fireEvent.change(screen.getByLabelText(/Simulate solar time of day/i), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Auto-Generate 1 Reading' }));

    await waitFor(() =>
      expect(api.simulatorGenerateSelf).toHaveBeenCalledWith(
        { weather: 'overcast', solarHour: 14 },
        1,
      ),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Pending Operator Verification');
    expect(screen.getByRole('status')).toHaveTextContent('+5.125 kWh');
  });
});

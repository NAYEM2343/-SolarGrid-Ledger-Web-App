import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminVerificationsPage from '../AdminVerificationsPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      readings: vi.fn(),
      verifyReading: vi.fn(),
      deleteReading: vi.fn(),
    },
  };
});

describe('AdminVerificationsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.readings.mockResolvedValue({
      data: [
        {
          id: 55,
          participantId: 1,
          participantName: 'Amina Rahman',
          zoneId: 1,
          zoneName: 'Riverside Cluster',
          recordedAt: '2026-12-18T18:00:00Z',
          generatedKwh: 32,
          consumedKwh: 14,
          batteryStateOfChargePct: 72,
          verificationStatus: 'unverified',
        },
      ],
      meta: { page: 1, totalPages: 1, total: 1 },
    });
  });

  it('approves an unverified reading and refreshes queue', async () => {
    api.verifyReading.mockResolvedValue({ id: 55, verificationStatus: 'verified' });
    renderWithSession(<AdminVerificationsPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByText('Amina Rahman')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Verify/i }));
    await waitFor(() => expect(api.verifyReading).toHaveBeenCalledWith(55, 10));
    expect(await screen.findByRole('status')).toHaveTextContent('Reading #55 verified');
  });

  it('requires confirmation before rejecting/deleting a reading', async () => {
    api.deleteReading.mockResolvedValue({ id: 55, deleted: true });
    renderWithSession(<AdminVerificationsPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    await screen.findByText('Amina Rahman');

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(api.deleteReading).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Reject & Delete' }));
    await waitFor(() => expect(api.deleteReading).toHaveBeenCalledWith(55, 10));
    expect(await screen.findByRole('status')).toHaveTextContent('rejected and deleted');
  });
});

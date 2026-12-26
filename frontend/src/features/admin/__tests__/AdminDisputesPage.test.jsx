import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminDisputesPage from '../AdminDisputesPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      disputes: vi.fn(),
      resolveDispute: vi.fn(),
    },
  };
});

describe('AdminDisputesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.disputes.mockResolvedValue([
      {
        id: 1,
        ledgerId: '3',
        raisedByName: 'Selina Karim',
        sellerName: 'Amina Rahman',
        buyerName: 'Selina Karim',
        zoneName: 'Riverside Cluster',
        quantityKwh: 10.125,
        totalCredits: 93.66,
        reason: 'Interval discrepancy',
        status: 'open',
        createdAt: '2026-12-18T12:00:00.000Z',
      },
    ]);
  });

  it('resolves an open dispute with reversal and reports linked REVERSAL ID', async () => {
    api.resolveDispute.mockResolvedValue({ id: 1, status: 'resolved_reversed', reversalLedgerId: 'led_rev_1' });
    renderWithSession(<AdminDisputesPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByText('Interval discrepancy')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Reverse Trade/i }));
    fireEvent.change(screen.getByPlaceholderText(/Document the operator finding/i), {
      target: { value: 'Verified mismatch, reversing trade' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Reverse Trade' }));

    await waitFor(() =>
      expect(api.resolveDispute).toHaveBeenCalledWith(
        1,
        { action: 'reverse', resolutionNote: 'Verified mismatch, reversing trade' },
        10,
      ),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('led_rev_1');
  });
});

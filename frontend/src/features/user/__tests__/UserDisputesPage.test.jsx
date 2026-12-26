import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UserDisputesPage from '../UserDisputesPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      disputes: vi.fn(),
      deleteDispute: vi.fn(),
    },
  };
});

describe('UserDisputesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.disputes.mockResolvedValue([
      {
        id: 1,
        ledgerId: '3',
        raisedBy: 3,
        sellerName: 'Amina Rahman',
        buyerName: 'Selina Karim',
        zoneName: 'Riverside Cluster',
        quantityKwh: 10.125,
        totalCredits: 93.66,
        reason: 'Evening meter interval check',
        status: 'open',
        createdAt: '2026-12-18T12:00:00.000Z',
      },
    ]);
  });

  it('lists resident disputes and confirms withdrawal via DELETE /api/disputes/:id', async () => {
    api.deleteDispute.mockResolvedValue({ id: 1, deleted: true });
    renderWithSession(<UserDisputesPage />, { session: { actor: mockParticipants[1] } });
    expect(await screen.findByText('Evening meter interval check')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Withdraw Dispute' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(api.deleteDispute).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Withdraw Dispute' })[1]);
    await waitFor(() => expect(api.deleteDispute).toHaveBeenCalledWith(1, 3));
    expect(await screen.findByRole('status')).toHaveTextContent('withdrawn and removed');
  });
});

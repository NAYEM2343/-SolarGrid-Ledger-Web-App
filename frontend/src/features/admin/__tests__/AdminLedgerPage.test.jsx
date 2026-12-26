import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminLedgerPage from '../AdminLedgerPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      ledger: vi.fn(),
      reverseLedger: vi.fn(),
    },
  };
});

describe('AdminLedgerPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.ledger.mockResolvedValue({
      data: {
        entries: [
          {
            entryId: 2,
            entryType: 'REVERSAL',
            reversesLedgerId: 1,
            reason: 'Double billing dispute',
            buyerId: 3,
            buyerName: 'Selina Karim',
            sellerId: 1,
            sellerName: 'Amina Rahman',
            zoneId: 1,
            quantityKwh: 4,
            totalCredits: 34,
            status: 'reversal',
            createdAt: '2026-12-20T12:00:00Z',
          },
          {
            entryId: 3,
            entryType: 'P2P_TRADE',
            buyerId: 3,
            buyerName: 'Selina Karim',
            sellerId: 1,
            sellerName: 'Amina Rahman',
            zoneId: 1,
            quantityKwh: 2,
            totalCredits: 17,
            status: 'completed',
            createdAt: '2026-12-20T11:00:00Z',
          },
        ],
      },
      meta: { total: 2 },
    });
  });

  it('displays reversal relationships and posts an append-only reversal via dialog', async () => {
    api.reverseLedger.mockResolvedValue({ entryId: 4, entryType: 'REVERSAL' });
    renderWithSession(<AdminLedgerPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findAllByText(/Double billing dispute/i)).not.toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Reverse' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Audit Reason/i), {
      target: { value: 'Verified metering error' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Reversal' }));

    await waitFor(() => expect(api.reverseLedger).toHaveBeenCalledWith(3, 'Verified metering error', 10));
    expect(await screen.findByRole('status')).toHaveTextContent('REVERSAL entry posted for trade #3');
  });
});

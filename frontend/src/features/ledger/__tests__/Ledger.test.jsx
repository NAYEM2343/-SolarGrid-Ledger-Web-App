import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Ledger from '../pages/Ledger.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      ledger: vi.fn(),
    },
  };
});

describe('Ledger (Resident Portal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders immutable personal trades and linked reversal entries with no edit/delete controls', async () => {
    api.ledger.mockResolvedValue({
      data: {
        summary: { boughtKwh: 5, soldKwh: 10, spentCredits: 40, earnedCredits: 85 },
        entries: [
          {
            entryId: 10,
            entryType: 'REVERSAL',
            reversesLedgerId: 9,
            reason: 'Meter dispute',
            buyerId: 1,
            buyerName: 'Amina Rahman',
            sellerId: 4,
            sellerName: 'Imran Chowdhury',
            zoneId: 2,
            quantityKwh: 5,
            totalCredits: 40,
            status: 'reversal',
            createdAt: '2026-12-20T12:00:00Z',
          },
          {
            entryId: 9,
            entryType: 'P2P_TRADE',
            buyerId: 1,
            buyerName: 'Amina Rahman',
            sellerId: 4,
            sellerName: 'Imran Chowdhury',
            zoneId: 2,
            quantityKwh: 5,
            totalCredits: 40,
            status: 'reversed',
            createdAt: '2026-12-20T10:00:00Z',
          },
        ],
      },
      meta: { total: 2 },
    });

    renderWithSession(<Ledger />, { session: { actor: mockParticipants[0] } });
    expect(await screen.findByText('Reversed Trade')).toBeInTheDocument();
    expect(screen.getAllByText(/Reverses #9/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Meter dispute/i).length).toBeGreaterThan(0);
    expect(screen.getByText('85.00 SC')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete|Edit|Reverse/i })).not.toBeInTheDocument();
  });

  it('shows empty state when no entries exist', async () => {
    api.ledger.mockResolvedValue({ data: { entries: [], summary: null }, meta: { total: 0 } });
    renderWithSession(<Ledger />, { session: { actor: mockParticipants[0] } });
    expect(await screen.findByText('No ledger entries yet')).toBeInTheDocument();
  });
});

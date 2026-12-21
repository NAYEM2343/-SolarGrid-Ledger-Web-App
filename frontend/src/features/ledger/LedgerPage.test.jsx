import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LedgerPage from './LedgerPage.jsx';
import * as tradesApi from '../../services/tradesApi.js';

vi.mock('../../services/tradesApi.js', () => ({
  fetchLedger: vi.fn(),
}));

describe('LedgerPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders ledger rows and loads more on button click', async () => {
    tradesApi.fetchLedger
      .mockResolvedValueOnce({
        total: 2,
        summary: {
          boughtKwh: 5,
          soldKwh: 0,
          spentCredits: 42.5,
          earnedCredits: 0,
          unit: 'credits',
        },
        entries: [
          {
            entryId: 'le-1',
            tradeId: 't-1',
            createdAt: '2026-12-20T10:00:00.000Z',
            buyerName: 'Selina Karim',
            sellerName: 'Amina Rahman',
            quantityKwh: 5,
            pricePerKwh: 8.5,
            totalCredits: 42.5,
            unit: 'credits',
          },
        ],
      })
      .mockResolvedValueOnce({
        total: 2,
        entries: [
          {
            entryId: 'le-2',
            tradeId: 't-2',
            createdAt: '2026-12-20T11:00:00.000Z',
            buyerName: 'Selina Karim',
            sellerName: 'Imran Chowdhury',
            quantityKwh: 10,
            pricePerKwh: 8.0,
            totalCredits: 80,
            unit: 'credits',
          },
        ],
      });

    render(<LedgerPage />);

    await screen.findByText('t-1');
    expect(screen.getByText('Amina Rahman')).toBeInTheDocument();
    expect(screen.getByText('Bought')).toBeInTheDocument();
    expect(screen.getByText('5 kWh')).toBeInTheDocument();

    const loadMoreBtn = screen.getByRole('button', { name: 'Load more' });
    fireEvent.click(loadMoreBtn);

    await screen.findByText('t-2');
    expect(screen.getByText('Imran Chowdhury')).toBeInTheDocument();
    expect(tradesApi.fetchLedger).toHaveBeenCalledTimes(2);
    expect(tradesApi.fetchLedger).toHaveBeenNthCalledWith(2, { limit: 25, offset: 1 });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });
});

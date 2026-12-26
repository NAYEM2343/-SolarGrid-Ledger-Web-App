import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Market from '../pages/Market.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      listings: vi.fn(),
      quoteTrade: vi.fn(),
      executeTrade: vi.fn(),
      createListing: vi.fn(),
      updateListing: vi.fn(),
      cancelListing: vi.fn(),
    },
  };
});

const openListings = [
  {
    id: 1,
    seller: { id: 1, name: 'Amina Rahman', role: 'prosumer' },
    zone: { id: 1, name: 'Riverside Cluster' },
    quantityKwh: 40,
    remainingKwh: 25,
    soldKwh: 15,
    pricePerKwh: 8.5,
    status: 'open',
    expiresAt: '2027-01-15T12:00:00.000Z',
    actions: { canEdit: true, canCancel: true },
  },
  {
    id: 2,
    seller: { id: 4, name: 'Imran Chowdhury', role: 'prosumer' },
    zone: { id: 2, name: 'Hillcrest Cluster' },
    quantityKwh: 60,
    remainingKwh: 60,
    soldKwh: 0,
    pricePerKwh: 8.0,
    status: 'open',
    expiresAt: '2027-01-18T12:00:00.000Z',
    actions: { canEdit: false, canCancel: false },
  },
];

describe('Market', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listings.mockResolvedValue({
      data: openListings,
      meta: { page: 1, totalPages: 1, total: 2 },
    });
    api.quoteTrade.mockResolvedValue({
      listingId: '2',
      quantityKwh: 1,
      pricePerKwh: 8.0,
      totalCredits: 8.0,
      buyerBalance: 538.75,
      projectedBalance: 530.75,
      remainingAfterKwh: 59,
    });
    api.executeTrade.mockResolvedValue({
      data: { trade: { tradeId: 't1', totalCredits: 8.0 }, replayed: false },
      meta: { replayed: false },
    });
  });

  it('uses step=0.001 for quantity inputs and passes filter/sort parameters to API', async () => {
    renderWithSession(<Market />, { session: { actor: mockParticipants[0] } });
    await screen.findByText('Imran Chowdhury');

    const publishQty = screen.getByLabelText('Quantity (kWh)');
    expect(publishQty).toHaveAttribute('step', '0.001');

    fireEvent.change(screen.getByLabelText('Sort Order'), { target: { value: 'price_asc' } });
    await waitFor(() =>
      expect(api.listings).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'price_asc', status: 'open' }),
        1,
        { includeMeta: true },
      ),
    );
  });

  it('shows server quote with projected balance and reuses idempotency key on retry', async () => {
    api.executeTrade
      .mockRejectedValueOnce(new Error('Temporary network error'))
      .mockResolvedValueOnce({
        data: { trade: { tradeId: 't1', totalCredits: 8.0 }, replayed: true },
        meta: { replayed: true },
      });

    renderWithSession(<Market />, { session: { actor: mockParticipants[0] } });
    await screen.findByText('Imran Chowdhury');

    fireEvent.click(screen.getByRole('button', { name: 'Preview Trade' }));
    expect(await screen.findByText('530.75 SC')).toBeInTheDocument();
    expect(screen.getByText('59.000 kWh')).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: 'Confirm Atomic Trade' });
    fireEvent.click(confirmBtn);
    await screen.findByText(/Temporary network error/i);
    const firstKey = api.executeTrade.mock.calls[0][2];

    fireEvent.click(screen.getByRole('button', { name: 'Retry Atomic Trade' }));
    await screen.findByText(/Idempotent replay returned existing trade/i);
    const secondKey = api.executeTrade.mock.calls[1][2];
    expect(secondKey).toBe(firstKey);
  });

  it('allows owner to open edit modal and submit PATCH /api/listings/:id', async () => {
    api.updateListing.mockResolvedValue({ ...openListings[0], pricePerKwh: 9.0 });
    renderWithSession(<Market />, { session: { actor: mockParticipants[0] } });
    await screen.findByText(/Amina Rahman/);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const priceField = screen.getByLabelText('Unit Price (SC / kWh)');
    fireEvent.change(priceField, { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(api.updateListing).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ quantityKwh: 40, pricePerKwh: 9 }),
        1,
      ),
    );
  });
});

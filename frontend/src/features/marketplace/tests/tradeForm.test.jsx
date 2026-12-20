import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TradeForm from '../TradeForm.jsx';
import * as tradesApi from '../../../services/tradesApi.js';

vi.mock('../../../services/tradesApi.js', () => ({
  quoteTrade: vi.fn(),
  executeTrade: vi.fn(),
  setTradesActorProvider: vi.fn(),
}));

const LISTING = {
  id: 1,
  remainingKwh: 40,
  pricePerKwh: 8.5,
  seller: { id: 1, name: 'Amina Rahman' },
};

describe('TradeForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('completes quote -> confirm -> receipt flow', async () => {
    tradesApi.quoteTrade.mockResolvedValueOnce({
      sellerName: 'Amina Rahman',
      quantityKwh: 5,
      pricePerKwh: 8.5,
      totalCredits: 42.5,
      unit: 'credits',
    });
    tradesApi.executeTrade.mockResolvedValueOnce({
      replayed: false,
      trade: {
        tradeId: 't-1',
        buyerName: 'Selina Karim',
        sellerName: 'Amina Rahman',
        quantityKwh: 5,
        pricePerKwh: 8.5,
        totalCredits: 42.5,
        unit: 'credits',
        createdAt: '2026-12-20T10:00:00.000Z',
      },
    });
    const onTraded = vi.fn();

    render(<TradeForm listing={LISTING} onTraded={onTraded} />);

    fireEvent.change(screen.getByLabelText('Quantity (kWh)'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review trade' }));

    await screen.findByText(/Calculated by the server/i);
    expect(screen.getByText('42.5 credits')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm trade' }));

    await screen.findByText('Trade completed');
    expect(screen.getByText('t-1')).toBeInTheDocument();
    expect(onTraded).toHaveBeenCalledTimes(1);
  });

  it('shows insufficient-quantity error and returns to input step', async () => {
    tradesApi.quoteTrade.mockResolvedValueOnce({
      sellerName: 'Amina Rahman',
      quantityKwh: 50,
      pricePerKwh: 8.5,
      totalCredits: 425,
      unit: 'credits',
    });
    const err = new Error('Only 40 kWh is available; you requested 50 kWh.');
    err.code = 'INSUFFICIENT_QUANTITY';
    err.status = 409;
    tradesApi.executeTrade.mockRejectedValueOnce(err);

    render(<TradeForm listing={LISTING} />);

    fireEvent.change(screen.getByLabelText('Quantity (kWh)'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review trade' }));

    await screen.findByRole('button', { name: 'Confirm trade' });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm trade' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Only 40 kWh is available/i);
    expect(screen.getByRole('button', { name: 'Review trade' })).toBeInTheDocument();
  });

  it('sends only one execute request on double-click', async () => {
    tradesApi.quoteTrade.mockResolvedValueOnce({
      sellerName: 'Amina Rahman',
      quantityKwh: 5,
      pricePerKwh: 8.5,
      totalCredits: 42.5,
      unit: 'credits',
    });
    let resolveTrade;
    tradesApi.executeTrade.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveTrade = resolve;
        }),
    );

    render(<TradeForm listing={LISTING} />);

    fireEvent.change(screen.getByLabelText('Quantity (kWh)'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review trade' }));

    const confirmBtn = await screen.findByRole('button', { name: 'Confirm trade' });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(tradesApi.executeTrade).toHaveBeenCalledTimes(1);

    resolveTrade({
      replayed: false,
      trade: {
        tradeId: 't-2',
        buyerName: 'Selina Karim',
        sellerName: 'Amina Rahman',
        quantityKwh: 5,
        pricePerKwh: 8.5,
        totalCredits: 42.5,
        unit: 'credits',
        createdAt: '2026-12-20T10:00:00.000Z',
      },
    });

    await waitFor(() => expect(screen.getByText('Trade completed')).toBeInTheDocument());
  });
});

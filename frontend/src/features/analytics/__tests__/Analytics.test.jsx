import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Analytics from '../pages/Analytics.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      analytics: vi.fn(),
    },
  };
});

describe('Analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.analytics.mockImplementation(async (kind, query) => {
      if (kind === 'energy') {
        return {
          periods: [
            { periodStart: '2026-12-14', periodLabel: query.groupBy === 'week' ? 'Week of 2026-12-14' : '2026-12-14', generatedKwh: 120, consumedKwh: 80 },
          ],
          totals: { generatedKwh: 120, consumedKwh: 80, surplusKwh: 40, readingCount: 9 },
        };
      }
      if (kind === 'trades') {
        return {
          periods: [
            { periodStart: '2026-12-14', periodLabel: '2026-12-14', tradedKwh: 15, settlementAmount: 120, tradeCount: 2 },
          ],
          totals: { tradedKwh: 15, settlementAmount: 120, tradeCount: 2, averagePricePerKwh: 8 },
        };
      }
      if (kind === 'zones') {
        return { zones: [{ zoneId: 1, zoneName: 'Riverside Cluster', generatedKwh: 120, consumedKwh: 80, surplusKwh: 40, tradeCount: 2, tradedKwh: 15, settlementAmount: 120 }] };
      }
      if (kind === 'participants') {
        return { participants: [{ participantRef: 'P-ABC123', generatedKwh: 90, consumedKwh: 40, surplusKwh: 50 }] };
      }
      if (kind === 'activity') {
        return {
          totals: { listingsCreated: 5 },
          tradeStatusSummary: [
            { status: 'completed', tradeCount: 2 },
            { status: 'reversed', tradeCount: 1 },
            { status: 'reversal', tradeCount: 1 },
          ],
        };
      }
      return {};
    });
  });

  it('calls all 5 analytics endpoints and updates charts when switching Weekly grouping', async () => {
    renderWithSession(<Analytics />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByText('P-ABC123')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /generation versus consumption/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /trading volume over time/i })).toBeInTheDocument();
    expect(screen.getByText('1 REVERSAL ledger row')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Weekly' }));
    await waitFor(() =>
      expect(api.analytics).toHaveBeenCalledWith(
        'energy',
        expect.objectContaining({ groupBy: 'week' }),
        10,
      ),
    );
    await waitFor(() =>
      expect(api.analytics).toHaveBeenCalledWith(
        'trades',
        expect.objectContaining({ groupBy: 'week' }),
        10,
      ),
    );
  });

  it('displays API error cleanly if analytics request fails', async () => {
    api.analytics.mockRejectedValue(new Error('Invalid date range.'));
    renderWithSession(<Analytics />, { session: { actor: mockParticipants[2], portal: 'admin' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid date range.');
  });
});

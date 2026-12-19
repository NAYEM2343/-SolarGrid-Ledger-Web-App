export const DEFAULT_LEDGER_FILTERS = { status: 'all', zoneId: 'all' };

export function filterLedger(entries, filters) {
  return entries
    .filter((row) => (filters.status === 'all' ? true : row.status === filters.status))
    .filter((row) => (filters.zoneId === 'all' ? true : row.zoneId === filters.zoneId))
    .sort((a, b) => new Date(b.tradedAt) - new Date(a.tradedAt));
}

/** Only completed trades count toward energy traded and settlement volume. */
export function summarizeLedger(entries) {
  const completed = entries.filter((row) => row.status === 'completed');
  return {
    completedCount: completed.length,
    energyKwh: completed.reduce((sum, row) => sum + row.quantityKwh, 0),
    settlementTotal: completed.reduce((sum, row) => sum + row.amount, 0),
  };
}

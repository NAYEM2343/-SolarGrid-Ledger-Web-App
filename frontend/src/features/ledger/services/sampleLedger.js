/** FICTIONAL sample data. Replace with GET /api/trades/ledger in Task 04. */
const entry = (id, buyerName, sellerName, zoneId, quantityKwh, pricePerKwh, status, tradedAt) => ({
  id,
  buyerName,
  sellerName,
  zoneId,
  quantityKwh,
  pricePerKwh,
  amount: Math.round(quantityKwh * pricePerKwh * 100) / 100,
  status,
  tradedAt,
});

export const SAMPLE_LEDGER = [
  entry('TR-5007', 'Sample Consumer 09', 'Sample Prosumer 14', 'ZN-04', 20.0, 6.8, 'completed', '2026-12-18T16:20:00Z'),
  entry('TR-5006', 'Sample Consumer 22', 'Sample Prosumer 21', 'ZN-03', 12.5, 6.9, 'completed', '2026-12-18T13:05:00Z'),
  entry('TR-5005', 'Sample Prosumer 07', 'Sample Prosumer 03', 'ZN-01', 8.0, 7.2, 'disputed', '2026-12-17T17:40:00Z'),
  entry('TR-5004', 'Sample Consumer 09', 'Sample Prosumer 16', 'ZN-04', 35.0, 6.5, 'completed', '2026-12-17T11:15:00Z'),
  entry('TR-5003', 'Sample Consumer 18', 'Sample Prosumer 11', 'ZN-02', 15.0, 8.1, 'reversed', '2026-12-16T15:30:00Z'),
  entry('TR-5002', 'Sample Consumer 22', 'Sample Prosumer 03', 'ZN-01', 22.0, 7.0, 'completed', '2026-12-16T09:50:00Z'),
  entry('TR-5001', 'Sample Prosumer 11', 'Sample Prosumer 07', 'ZN-01', 10.0, 7.9, 'completed', '2026-12-15T14:25:00Z'),
];

export const TRADE_STATUS_LABEL = { completed: 'Completed', reversed: 'Reversed', disputed: 'Disputed' };
export const TRADE_STATUS_TONE = { completed: 'success', reversed: 'neutral', disputed: 'warning' };

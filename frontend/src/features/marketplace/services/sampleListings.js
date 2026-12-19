/** FICTIONAL sample data. Replace with GET /api/listings and GET /api/participants in Task 04. */
export const SAMPLE_SELLERS = [
  { id: 'PT-003', name: 'Sample Prosumer 03', zoneId: 'ZN-01' },
  { id: 'PT-007', name: 'Sample Prosumer 07', zoneId: 'ZN-01' },
  { id: 'PT-011', name: 'Sample Prosumer 11', zoneId: 'ZN-02' },
  { id: 'PT-014', name: 'Sample Prosumer 14', zoneId: 'ZN-04' },
  { id: 'PT-016', name: 'Sample Prosumer 16', zoneId: 'ZN-04' },
  { id: 'PT-021', name: 'Sample Prosumer 21', zoneId: 'ZN-03' },
];

export const SAMPLE_LISTINGS = [
  { id: 'LS-2008', sellerName: 'Sample Prosumer 14', zoneId: 'ZN-04', remainingKwh: 120.0, pricePerKwh: 6.8, status: 'open', createdAt: '2026-12-18T15:10:00Z', expiresAt: '2026-12-22T18:00:00Z' },
  { id: 'LS-2007', sellerName: 'Sample Prosumer 03', zoneId: 'ZN-01', remainingKwh: 45.5, pricePerKwh: 7.2, status: 'open', createdAt: '2026-12-18T11:30:00Z', expiresAt: '2026-12-21T18:00:00Z' },
  { id: 'LS-2006', sellerName: 'Sample Prosumer 16', zoneId: 'ZN-04', remainingKwh: 0, pricePerKwh: 6.5, status: 'sold', createdAt: '2026-12-17T16:45:00Z', expiresAt: '2026-12-20T18:00:00Z' },
  { id: 'LS-2005', sellerName: 'Sample Prosumer 11', zoneId: 'ZN-02', remainingKwh: 30.0, pricePerKwh: 8.1, status: 'open', createdAt: '2026-12-17T09:20:00Z', expiresAt: '2026-12-19T23:00:00Z' },
  { id: 'LS-2004', sellerName: 'Sample Prosumer 07', zoneId: 'ZN-01', remainingKwh: 18.0, pricePerKwh: 7.9, status: 'cancelled', createdAt: '2026-12-16T13:05:00Z', expiresAt: '2026-12-19T18:00:00Z' },
  { id: 'LS-2003', sellerName: 'Sample Prosumer 21', zoneId: 'ZN-03', remainingKwh: 62.0, pricePerKwh: 6.9, status: 'open', createdAt: '2026-12-16T08:40:00Z', expiresAt: '2026-12-23T18:00:00Z' },
  { id: 'LS-2002', sellerName: 'Sample Prosumer 03', zoneId: 'ZN-01', remainingKwh: 25.0, pricePerKwh: 7.0, status: 'expired', createdAt: '2026-12-12T10:00:00Z', expiresAt: '2026-12-15T18:00:00Z' },
];

export const LISTING_STATUS_LABEL = { open: 'Open', sold: 'Sold', cancelled: 'Cancelled', expired: 'Expired' };
export const LISTING_STATUS_TONE = { open: 'success', sold: 'info', cancelled: 'neutral', expired: 'warning' };

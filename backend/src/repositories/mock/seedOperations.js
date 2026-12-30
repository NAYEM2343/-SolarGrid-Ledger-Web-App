// DEMONSTRATION DATA ONLY — mirrors database/seed/01_seed_demo_data.sql
// trades and balances exactly, plus deterministic seed rows for the 6 new
// domain tables (smart_meters, tariff_plans, wallet_transactions,
// grid_maintenance_logs, trade_disputes, carbon_certificates).

import {
  DEFAULT_CO2_FACTOR_KG_PER_KWH,
  DEFAULT_MAX_PRICE_PER_KWH,
  DEFAULT_MIN_PRICE_PER_KWH,
} from '../../config/bdAssumptions.js';

export const SEED_TARIFF_PLANS = [
  {
    id: 1,
    zoneId: 1,
    planName: 'Mirpur Community TOU',
    minPricePerKwh: DEFAULT_MIN_PRICE_PER_KWH,
    maxPricePerKwh: DEFAULT_MAX_PRICE_PER_KWH,
    utilityFeedInRate: 5.5,
    co2FactorKgPerKwh: DEFAULT_CO2_FACTOR_KG_PER_KWH,
    effectiveFrom: '2026-11-01T00:00:00.000Z',
    effectiveTo: null,
    isActive: true,
  },
  {
    id: 2,
    zoneId: 2,
    planName: 'Dhanmondi Solar Standard',
    minPricePerKwh: DEFAULT_MIN_PRICE_PER_KWH,
    maxPricePerKwh: DEFAULT_MAX_PRICE_PER_KWH,
    utilityFeedInRate: 5.25,
    co2FactorKgPerKwh: DEFAULT_CO2_FACTOR_KG_PER_KWH,
    effectiveFrom: '2026-11-01T00:00:00.000Z',
    effectiveTo: null,
    isActive: true,
  },
  {
    id: 3,
    zoneId: 3,
    planName: 'Agrabad Resilience Tariff',
    minPricePerKwh: DEFAULT_MIN_PRICE_PER_KWH,
    maxPricePerKwh: DEFAULT_MAX_PRICE_PER_KWH,
    utilityFeedInRate: 5.0,
    co2FactorKgPerKwh: DEFAULT_CO2_FACTOR_KG_PER_KWH,
    effectiveFrom: '2026-11-01T00:00:00.000Z',
    effectiveTo: null,
    isActive: true,
  },
];

// One meter per non-operator resident; Operator #10 (Kamal Sarker) has no meter.
export const SEED_SMART_METERS = [
  { id: 1, participantId: 1, serialNumber: 'SM-MIR-001', inverterModel: 'SunGrow SG5K', ratedCapacityKw: 5.0, meterStatus: 'active', installedAt: '2026-11-01T00:00:00.000Z' },
  { id: 2, participantId: 2, serialNumber: 'SM-MIR-002', inverterModel: 'Fronius Primo 6.0', ratedCapacityKw: 6.0, meterStatus: 'active', installedAt: '2026-11-01T00:00:00.000Z' },
  { id: 3, participantId: 3, serialNumber: 'SM-MIR-003', inverterModel: 'GridPulse Consumer-M1', ratedCapacityKw: 0.0, meterStatus: 'active', installedAt: '2026-11-01T00:00:00.000Z' },
  { id: 4, participantId: 4, serialNumber: 'SM-DHA-001', inverterModel: 'Huawei SUN2000', ratedCapacityKw: 6.5, meterStatus: 'active', installedAt: '2026-11-02T00:00:00.000Z' },
  { id: 5, participantId: 5, serialNumber: 'SM-DHA-002', inverterModel: 'SunGrow SG5K', ratedCapacityKw: 3.5, meterStatus: 'active', installedAt: '2026-11-02T00:00:00.000Z' },
  { id: 6, participantId: 6, serialNumber: 'SM-DHA-003', inverterModel: 'GridPulse Consumer-M1', ratedCapacityKw: 0.0, meterStatus: 'active', installedAt: '2026-11-02T00:00:00.000Z' },
  { id: 7, participantId: 7, serialNumber: 'SM-AGR-001', inverterModel: 'Fronius Primo 6.0', ratedCapacityKw: 8.0, meterStatus: 'active', installedAt: '2026-11-03T00:00:00.000Z' },
  { id: 8, participantId: 8, serialNumber: 'SM-AGR-002', inverterModel: 'Huawei SUN2000', ratedCapacityKw: 5.5, meterStatus: 'maintenance', installedAt: '2026-11-03T00:00:00.000Z' },
  { id: 9, participantId: 9, serialNumber: 'SM-AGR-003', inverterModel: 'GridPulse Consumer-M1', ratedCapacityKw: 0.0, meterStatus: 'active', installedAt: '2026-11-03T00:00:00.000Z' },
];

// 4 strictly SAME-ZONE seeded P2P trades (no cross-microgrid transfers).
// Zone 3 Agrabad: Nusrat (#7) -> Rafiq (#8) and Mitu (#9)
// Zone 1 Mirpur:  Amina (#1)  -> Selina (#3) and Tariq (#2)
export const SEED_LEDGER_TRADES = [
  {
    id: '1',
    tradeId: 'trd_seed_0001',
    entryType: 'P2P_TRADE',
    listingId: '6',
    buyerId: 8,
    buyerName: 'Rafiq Uddin',
    sellerId: 7,
    sellerName: 'Nusrat Jahan',
    zoneId: 3,
    quantityKwh: 12.0,
    pricePerKwh: 7.2,
    totalCredits: 86.4,
    totalCents: 8640,
    unit: 'BDT',
    idempotencyKey: 'seed-trade-0001',
    reversesLedgerId: null,
    reason: null,
    status: 'completed',
    createdAt: '2026-12-11T10:00:00.000Z',
  },
  {
    id: '2',
    tradeId: 'trd_seed_0002',
    entryType: 'P2P_TRADE',
    listingId: '6',
    buyerId: 9,
    buyerName: 'Mitu Akter',
    sellerId: 7,
    sellerName: 'Nusrat Jahan',
    zoneId: 3,
    quantityKwh: 8.0,
    pricePerKwh: 7.2,
    totalCredits: 57.6,
    totalCents: 5760,
    unit: 'BDT',
    idempotencyKey: 'seed-trade-0002',
    reversesLedgerId: null,
    reason: null,
    status: 'completed',
    createdAt: '2026-12-12T16:20:00.000Z',
  },
  {
    id: '3',
    tradeId: 'trd_seed_0003',
    entryType: 'P2P_TRADE',
    listingId: '2',
    buyerId: 3,
    buyerName: 'Selina Karim',
    sellerId: 1,
    sellerName: 'Amina Rahman',
    zoneId: 1,
    quantityKwh: 10.125,
    pricePerKwh: 9.25,
    totalCredits: 93.66,
    totalCents: 9366,
    unit: 'BDT',
    idempotencyKey: 'seed-trade-0003',
    reversesLedgerId: null,
    reason: null,
    status: 'completed',
    createdAt: '2026-12-17T09:15:00.000Z',
  },
  {
    id: '4',
    tradeId: 'trd_seed_0004',
    entryType: 'P2P_TRADE',
    listingId: '2',
    buyerId: 2,
    buyerName: 'Tariq Hossain',
    sellerId: 1,
    sellerName: 'Amina Rahman',
    zoneId: 1,
    quantityKwh: 4.875,
    pricePerKwh: 9.25,
    totalCredits: 45.09,
    totalCents: 4509,
    unit: 'BDT',
    idempotencyKey: 'seed-trade-0004',
    reversesLedgerId: null,
    reason: null,
    status: 'completed',
    createdAt: '2026-12-18T14:40:30.250Z',
  },
];

export const SEED_MAINTENANCE_LOGS = [
  {
    id: 1,
    zoneId: 1,
    meterId: null,
    loggedBy: 10,
    eventType: 'INSPECTION',
    severity: 'low',
    notes: 'Quarterly feeder inspection completed — all breakers nominal.',
    startedAt: '2026-11-18T09:00:00.000Z',
    resolvedAt: '2026-11-18T11:30:00.000Z',
  },
  {
    id: 2,
    zoneId: 2,
    meterId: null,
    loggedBy: 10,
    eventType: 'OUTAGE',
    severity: 'high',
    notes: 'Planned transformer relay swap; power restored on schedule.',
    startedAt: '2026-11-28T06:00:00.000Z',
    resolvedAt: '2026-11-28T08:15:00.000Z',
  },
  {
    id: 3,
    zoneId: 3,
    meterId: null,
    loggedBy: 10,
    eventType: 'DEGRADATION',
    severity: 'medium',
    notes: 'Voltage sag detected on Agrabad feeder; export capped at 55%.',
    startedAt: '2026-12-14T10:30:00.000Z',
    resolvedAt: null,
  },
  {
    id: 4,
    zoneId: 3,
    meterId: 8,
    loggedBy: 10,
    eventType: 'METER_FAULT',
    severity: 'medium',
    notes: 'Scheduled inverter firmware check on SM-AGR-002 (Rafiq Uddin).',
    startedAt: '2026-12-17T08:00:00.000Z',
    resolvedAt: null,
  },
];

export const SEED_DISPUTES = [
  {
    id: 1,
    ledgerId: '3',
    raisedBy: 3,
    status: 'open',
    reason: 'Evening meter interval looks slightly high compared to local inverter log.',
    resolvedBy: null,
    resolutionNote: null,
    reversalLedgerId: null,
    createdAt: '2026-12-18T12:00:00.000Z',
    resolvedAt: null,
  },
  {
    id: 2,
    ledgerId: '1',
    raisedBy: 8,
    status: 'dismissed',
    reason: 'Checking local Agrabad tariff calculation on settled trade.',
    resolvedBy: 10,
    resolutionNote: 'Verified settlement matches ৳7.20/kWh Agrabad listing.',
    reversalLedgerId: null,
    createdAt: '2026-12-13T09:00:00.000Z',
    resolvedAt: '2026-12-13T16:00:00.000Z',
  },
];

/**
 * Builds opening-credit and trade-settlement wallet transactions so every
 * resident's latest balanceAfterSc reconciles strictly to participants.walletBalance.
 */
export function buildSeedWalletTransactions(participants) {
  const rows = [];
  const runningCents = new Map();
  let nextId = 1;

  for (const p of participants) {
    if (p.role === 'operator') continue;
    const openCents = Math.round(Number(p.openingBalance ?? 0) * 100);
    runningCents.set(p.id, openCents);
    rows.push({
      id: nextId,
      participantId: p.id,
      ledgerId: null,
      txType: 'OPENING_CREDIT',
      amountSc: openCents / 100,
      direction: 'credit',
      balanceAfterSc: openCents / 100,
      description: 'Opening demo balance allocation (BDT demo money).',
      createdAt: '2026-11-01T00:00:00.000Z',
    });
    nextId += 1;
  }

  for (const trade of SEED_LEDGER_TRADES) {
    const buyerCents = (runningCents.get(trade.buyerId) ?? 0) - trade.totalCents;
    runningCents.set(trade.buyerId, buyerCents);
    rows.push({
      id: nextId,
      participantId: trade.buyerId,
      ledgerId: trade.id,
      txType: 'TRADE_DEBIT',
      amountSc: trade.totalCents / 100,
      direction: 'debit',
      balanceAfterSc: buyerCents / 100,
      description: `Purchased ${trade.quantityKwh.toFixed(3)} kWh from ${trade.sellerName} (Ledger #${trade.id}).`,
      createdAt: trade.createdAt,
    });
    nextId += 1;

    const sellerCents = (runningCents.get(trade.sellerId) ?? 0) + trade.totalCents;
    runningCents.set(trade.sellerId, sellerCents);
    rows.push({
      id: nextId,
      participantId: trade.sellerId,
      ledgerId: trade.id,
      txType: 'TRADE_CREDIT',
      amountSc: trade.totalCents / 100,
      direction: 'credit',
      balanceAfterSc: sellerCents / 100,
      description: `Sold ${trade.quantityKwh.toFixed(3)} kWh to ${trade.buyerName} (Ledger #${trade.id}).`,
      createdAt: trade.createdAt,
    });
    nextId += 1;
  }

  return rows;
}

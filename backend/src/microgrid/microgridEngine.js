import {
  BATTERY_DEFAULTS,
  BD_ZONES,
  DEFAULT_INTERCONNECTIONS,
} from '../config/bdAssumptions.js';
import { fromMilliKwh, toMilliKwh } from '../shared/energy.js';

// Integer milli-kWh helpers keep conservation exact with zero floating-point drift.
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const floorMilli = (kwh) => Math.max(0, Math.floor((Number(kwh) || 0) * 1000 + 1e-9));
const round3 = (v) => {
  const r = Math.round(Number(v) * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};
const round2 = (v) => {
  const r = Math.round(Number(v) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};

export function getZoneMetadata(zoneId) {
  return BD_ZONES.find((z) => Number(z.id) === Number(zoneId)) ?? null;
}

/**
 * Checks whether an energy transfer / P2P trade is electrically allowed
 * between two microgrid zones.
 *
 * Rules:
 * - Same zone: allowed when the zone is not completely down without islanding.
 * - Cross-zone: strictly REJECTED unless an explicit interconnection exists with
 *   enabled === true, transferCapacityKw > 0, neither microgrid is offline, and
 *   requestedPowerKw <= transferCapacityKw.
 */
export function canTransferEnergy({
  fromZoneId,
  toZoneId,
  fromStatus = 'online',
  toStatus = 'online',
  requestedPowerKw = 0,
  interconnections = DEFAULT_INTERCONNECTIONS,
} = {}) {
  const fromRaw = fromZoneId == null || fromZoneId === '' ? null : String(fromZoneId);
  const toRaw = toZoneId == null || toZoneId === '' ? null : String(toZoneId);

  if (!fromRaw || !toRaw) {
    return { allowed: false, code: 'ZONE_REQUIRED', reason: 'Both seller and buyer microgrid zones must be defined.' };
  }

  if (fromRaw === toRaw) {
    const meta = getZoneMetadata(Number(fromRaw));
    if (fromStatus === 'offline') {
      if (meta && !meta.supportsIslanding) {
        return {
          allowed: false,
          code: 'MICROGRID_OFFLINE',
          reason: 'This microgrid is offline and does not support islanded local trading.',
        };
      }
      return {
        allowed: true,
        isCrossZone: false,
        islanded: true,
        lossRate: meta?.distributionLossRate ?? 0.04,
      };
    }
    return {
      allowed: true,
      isCrossZone: false,
      islanded: false,
      lossRate: meta?.distributionLossRate ?? 0.04,
    };
  }

  const fromId = Number(fromRaw);
  const toId = Number(toRaw);

  // Cross-zone transfer requires an explicit enabled tie-line interconnection.
  const link = interconnections.find(
    (ic) =>
      (Number(ic.fromZoneId) === fromId && Number(ic.toZoneId) === toId) ||
      (Number(ic.fromZoneId) === toId && Number(ic.toZoneId) === fromId),
  );

  if (!link || !link.enabled || Number(link.transferCapacityKw) <= 0) {
    return {
      allowed: false,
      code: 'CROSS_ZONE_TRADE_NOT_ALLOWED',
      reason: 'Cross-microgrid trading is prohibited: these zones have no enabled electrical interconnection.',
    };
  }

  if (fromStatus === 'offline' || toStatus === 'offline') {
    return {
      allowed: false,
      code: 'MICROGRID_OFFLINE',
      reason: 'Cannot transfer energy across an interconnection while either microgrid is offline.',
    };
  }

  const maxKw =
    fromStatus === 'degraded' || toStatus === 'degraded'
      ? Number(link.transferCapacityKw) * 0.55
      : Number(link.transferCapacityKw);

  if (Number(requestedPowerKw) > maxKw) {
    return {
      allowed: false,
      code: 'INTERCONNECTION_CAPACITY_EXCEEDED',
      reason: `Requested transfer (${round3(requestedPowerKw)} kW) exceeds active tie-line limit (${round3(maxKw)} kW).`,
      maxTransferKw: round3(maxKw),
    };
  }

  return {
    allowed: true,
    isCrossZone: true,
    interconnectionId: link.id,
    maxTransferKw: round3(maxKw),
    lossRate: Number(link.lossRate) || 0,
  };
}

/**
 * Physically consistent battery SOC step using capacity (kWh), power limits (kW),
 * and separate charge/discharge efficiencies (η_charge, η_discharge).
 *
 *   SOC_next = SOC_current + ((η_charge * E_charge - E_discharge / η_discharge) / C_battery) * 100
 *
 * Strictly enforces:
 * - SOC ∈ [minSocPct, maxSocPct]
 * - Never charges an already full battery; never discharges an empty battery.
 * - Respects maxChargePowerKw * intervalHours and maxDischargePowerKw * intervalHours.
 * - Reports exact batteryChargeKwh (grid/PV side input), batteryDischargeKwh (load side output),
 *   and batteryLossKwh so energy conservation holds identically!
 */
export function stepBatterySoc({
  currentSocPct,
  desiredChargeKwh = 0,
  desiredDischargeKwh = 0,
  intervalHours = 1,
  battery = BATTERY_DEFAULTS,
} = {}) {
  const capKwh = Math.max(0.001, Number(battery.capacityKwh ?? BATTERY_DEFAULTS.capacityKwh));
  const minSoc = Number(battery.minSocPct ?? BATTERY_DEFAULTS.minSocPct);
  const maxSoc = Number(battery.maxSocPct ?? BATTERY_DEFAULTS.maxSocPct);
  const etaCh = clamp(Number(battery.chargeEfficiency ?? BATTERY_DEFAULTS.chargeEfficiency), 0.1, 1.0);
  const etaDis = clamp(Number(battery.dischargeEfficiency ?? BATTERY_DEFAULTS.dischargeEfficiency), 0.1, 1.0);
  const maxChargeKw = Math.max(0, Number(battery.maxChargePowerKw ?? BATTERY_DEFAULTS.maxChargePowerKw));
  const maxDischargeKw = Math.max(0, Number(battery.maxDischargePowerKw ?? BATTERY_DEFAULTS.maxDischargePowerKw));
  const dt = Math.max(0, Number(intervalHours) || 0);

  const socStart = clamp(Number(currentSocPct ?? 50), minSoc, maxSoc);
  const storedStartKwh = (socStart / 100) * capKwh;
  const maxStoredKwh = (maxSoc / 100) * capKwh;
  const minStoredKwh = (minSoc / 100) * capKwh;

  let chargeKwh = 0;
  let dischargeKwh = 0;
  let chargeLossKwh = 0;
  let dischargeLossKwh = 0;

  if (desiredChargeKwh > 0 && socStart < maxSoc) {
    const headroomStoredKwh = Math.max(0, maxStoredKwh - storedStartKwh);
    const maxInputFromHeadroom = headroomStoredKwh / etaCh;
    const maxInputFromPower = maxChargeKw * dt;
    const actualInput = Math.min(desiredChargeKwh, maxInputFromHeadroom, maxInputFromPower);
    chargeKwh = actualInput;
    chargeLossKwh = actualInput * (1 - etaCh);
  } else if (desiredDischargeKwh > 0 && socStart > minSoc) {
    const availableStoredKwh = Math.max(0, storedStartKwh - minStoredKwh);
    const maxOutputFromStorage = availableStoredKwh * etaDis;
    const maxOutputFromPower = maxDischargeKw * dt;
    const actualOutput = Math.min(desiredDischargeKwh, maxOutputFromStorage, maxOutputFromPower);
    dischargeKwh = actualOutput;
    const withdrawnFromCells = actualOutput / etaDis;
    dischargeLossKwh = withdrawnFromCells - actualOutput;
  }

  const deltaStoredKwh = etaCh * chargeKwh - dischargeKwh / etaDis;
  const nextSocPct = clamp(socStart + (deltaStoredKwh / capKwh) * 100, minSoc, maxSoc);
  const storedEndKwh = (nextSocPct / 100) * capKwh;

  return {
    socStartPct: round2(socStart),
    socEndPct: round2(nextSocPct),
    storedStartKwh: round3(storedStartKwh),
    storedEndKwh: round3(storedEndKwh),
    chargeKwh: round3(chargeKwh),
    dischargeKwh: round3(dischargeKwh),
    chargeLossKwh: round3(chargeLossKwh),
    dischargeLossKwh: round3(dischargeLossKwh),
    totalBatteryLossKwh: round3(chargeLossKwh + dischargeLossKwh),
    capacityKwh: capKwh,
  };
}

/**
 * Interval-based microgrid energy balance model.
 *
 * Guarantees exact conservation (in integer milli-kWh):
 *   Generation + GridImport + BatteryDischarge
 *   === ServedConsumption + BatteryCharge + GridExport + Losses + CurtailedEnergy
 *
 * Also reports unmetDemandKwh (load shedding during offline/islanded deficit) separately.
 */
export function computeIntervalEnergyBalance({
  generationKwh = 0,
  demandKwh = 0,
  intervalHours = 1,
  gridStatus = 'online',
  zoneConfig = null,
  batteryState = null, // { socPct, capacityKwh, ... } or null if no battery
} = {}) {
  const dt = Math.max(1 / 3600, Number(intervalHours) || 1);
  const cfg = zoneConfig ?? {};
  const lossRate = clamp(Number(cfg.distributionLossRate ?? 0.04), 0, 0.25);
  const degradedRatio = clamp(Number(cfg.degradedTransferRatio ?? 0.55), 0, 1);
  const supportsIslanding = cfg.supportsIslanding !== false;

  const importLimitKwh =
    gridStatus === 'offline'
      ? 0
      : (Number(cfg.gridImportLimitKw ?? 200) * (gridStatus === 'degraded' ? degradedRatio : 1)) * dt;
  const exportLimitKwh =
    gridStatus === 'offline'
      ? 0
      : (Number(cfg.gridExportLimitKw ?? 120) * (gridStatus === 'degraded' ? degradedRatio : 1)) * dt;

  // Grid-following solar shuts down if main grid is offline and equipment cannot island.
  const rawGen = gridStatus === 'offline' && !supportsIslanding ? 0 : Math.max(0, Number(generationKwh) || 0);
  const rawDemand = Math.max(0, Number(demandKwh) || 0);

  let genMilli = floorMilli(rawGen);
  let demandMilli = floorMilli(rawDemand);
  let lineLossMilli = 0;
  let batteryChargeMilli = 0;
  let batteryDischargeMilli = 0;
  let gridImportMilli = 0;
  let gridExportMilli = 0;
  let curtailedMilli = 0;
  let unmetDemandMilli = 0;
  let batteryStep = null;

  // Step 1: apply local distribution loss to demanded energy transferred across the microgrid bus.
  const grossDemandMilli = demandMilli;
  lineLossMilli = Math.min(Math.round(grossDemandMilli * lossRate), Math.max(0, genMilli));

  const availableAfterLossMilli = genMilli - lineLossMilli;

  if (availableAfterLossMilli >= demandMilli) {
    // Surplus regime: serve 100% of demand, charge battery first, export excess up to feeder limit, curtail rest.
    const surplusMilli = availableAfterLossMilli - demandMilli;
    let remainingSurplusMilli = surplusMilli;

    if (batteryState) {
      batteryStep = stepBatterySoc({
        currentSocPct: batteryState.socPct,
        desiredChargeKwh: fromMilliKwh(remainingSurplusMilli),
        desiredDischargeKwh: 0,
        intervalHours: dt,
        battery: batteryState,
      });
      batteryChargeMilli = Math.min(remainingSurplusMilli, toMilliKwh(batteryStep.chargeKwh));
      remainingSurplusMilli -= batteryChargeMilli;
    }

    const exportCapMilli = floorMilli(exportLimitKwh);
    gridExportMilli = Math.min(remainingSurplusMilli, exportCapMilli);
    remainingSurplusMilli -= gridExportMilli;

    curtailedMilli = remainingSurplusMilli;
  } else {
    // Deficit regime: consume all local solar, discharge battery, import from utility if grid-connected, else shed load.
    let deficitMilli = demandMilli - availableAfterLossMilli;

    if (batteryState && deficitMilli > 0) {
      batteryStep = stepBatterySoc({
        currentSocPct: batteryState.socPct,
        desiredChargeKwh: 0,
        desiredDischargeKwh: fromMilliKwh(deficitMilli),
        intervalHours: dt,
        battery: batteryState,
      });
      batteryDischargeMilli = Math.min(deficitMilli, toMilliKwh(batteryStep.dischargeKwh));
      deficitMilli -= batteryDischargeMilli;
    }

    if (deficitMilli > 0) {
      const importCapMilli = floorMilli(importLimitKwh);
      gridImportMilli = Math.min(deficitMilli, importCapMilli);
      deficitMilli -= gridImportMilli;
    }

    unmetDemandMilli = deficitMilli;
  }

  const servedConsumptionMilli = demandMilli - unmetDemandMilli;

  const sourcesMilli = genMilli + gridImportMilli + batteryDischargeMilli;
  const sinksMilli =
    servedConsumptionMilli + batteryChargeMilli + gridExportMilli + lineLossMilli + curtailedMilli;
  const residualMilli = sourcesMilli - sinksMilli;

  return {
    intervalHours: round3(dt),
    gridStatus,
    supportsIslanding,
    generationKwh: fromMilliKwh(genMilli),
    demandKwh: fromMilliKwh(demandMilli),
    servedConsumptionKwh: fromMilliKwh(servedConsumptionMilli),
    unmetDemandKwh: fromMilliKwh(unmetDemandMilli),
    batteryChargeKwh: fromMilliKwh(batteryChargeMilli),
    batteryDischargeKwh: fromMilliKwh(batteryDischargeMilli),
    gridImportKwh: fromMilliKwh(gridImportMilli),
    gridExportKwh: fromMilliKwh(gridExportMilli),
    lossesKwh: fromMilliKwh(lineLossMilli),
    curtailedKwh: fromMilliKwh(curtailedMilli),
    balanceResidualKwh: fromMilliKwh(residualMilli),
    isBalanced: residualMilli === 0,
    battery: batteryStep,
    // Simulated local export available for peer allocation (NOT measured utility feeder export).
    simulatedAvailableExportKwh: fromMilliKwh(gridExportMilli),
    // Eligible displaced grid energy = solar used locally + solar exported locally (excludes losses & curtailment).
    eligibleDisplacedGridKwh: fromMilliKwh(
      Math.max(0, genMilli - lineLossMilli - curtailedMilli - batteryChargeMilli),
    ),
  };
}

/**
 * Computes a complete zone-level microgrid status & energy balance summary
 * from verified meter readings, smart meters, and zone metadata.
 */
export function summarizeZoneMicrogrid({
  zone,
  meters = [],
  readings = [],
  intervalHours = 24,
} = {}) {
  const meta = getZoneMetadata(zone?.id) ?? {};
  const installedSolarKw = meters.reduce(
    (sum, m) => sum + (Number(m.ratedCapacityKw) || 0),
    0,
  ) || Number(meta.installedSolarKw ?? 0);

  const batteryCount = meters.filter((m) => Number(m.ratedCapacityKw) > 0).length > 0
    ? Math.max(1, meters.filter((m) => Number(m.ratedCapacityKw) > 0).length)
    : 0;
  const batteryCapacityKwh = Number(meta.batteryCapacityKwh ?? batteryCount * BATTERY_DEFAULTS.capacityKwh);

  const verifiedGenMilli = readings.reduce((s, r) => s + toMilliKwh(r.generatedKwh), 0);
  const verifiedConMilli = readings.reduce((s, r) => s + toMilliKwh(r.consumedKwh), 0);

  const socValues = readings
    .map((r) => r.batteryStateOfChargePct)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  const avgSocPct = socValues.length > 0
    ? socValues.reduce((s, v) => s + v, 0) / socValues.length
    : 50;

  const balance = computeIntervalEnergyBalance({
    generationKwh: fromMilliKwh(verifiedGenMilli),
    demandKwh: fromMilliKwh(verifiedConMilli),
    intervalHours,
    gridStatus: zone?.gridStatus ?? meta.gridStatus ?? 'online',
    zoneConfig: { ...meta, ...zone },
    batteryState:
      batteryCapacityKwh > 0
        ? {
            ...BATTERY_DEFAULTS,
            capacityKwh: batteryCapacityKwh,
            socPct: avgSocPct,
            maxChargePowerKw: BATTERY_DEFAULTS.maxChargePowerKw * Math.max(1, batteryCount),
            maxDischargePowerKw: BATTERY_DEFAULTS.maxDischargePowerKw * Math.max(1, batteryCount),
          }
        : null,
  });

  return {
    zoneId: Number(zone?.id ?? meta.id),
    name: zone?.name ?? meta.name,
    location: zone?.location ?? meta.location,
    gridStatus: zone?.gridStatus ?? meta.gridStatus ?? 'online',
    supportsIslanding: meta.supportsIslanding !== false,
    distributionCapacityKw: Number(zone?.capacityKw ?? meta.capacityKw ?? 0),
    installedSolarKw: round2(installedSolarKw),
    batteryCapacityKwh: round2(batteryCapacityKwh),
    gridImportLimitKw: Number(meta.gridImportLimitKw ?? 0),
    gridExportLimitKw: Number(meta.gridExportLimitKw ?? 0),
    distributionLossRate: Number(meta.distributionLossRate ?? 0.04),
    averageBatterySocPct: round2(avgSocPct),
    estimatedStoredEnergyKwh: round3((avgSocPct / 100) * batteryCapacityKwh),
    energyBalance: balance,
    isSimulation: true,
    note: 'Simulated local microgrid balance — not measured utility feeder telemetry.',
  };
}

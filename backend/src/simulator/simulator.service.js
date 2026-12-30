import { AppError, ConflictError, ValidationError } from '../shared/errors.js';
import { generateReadingSample, getDhakaTimeParts, WEATHER_OPTIONS } from './telemetryModel.js';

export const MIN_INTERVAL_SEC = 10;
export const MAX_INTERVAL_SEC = 300;
export const DEFAULT_INTERVAL_SEC = 30;
export const DEFAULT_SOLAR_HOUR = 12;
export const DEFAULT_MAX_TICKS = 40;
export const MAX_ALLOWED_TICKS = 1000;
const DEFAULT_BOOT_DELAY_MS = 1500;
const MAX_COLLISION_RETRIES = 5;

function parseWeather(value, fallback, errors) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !WEATHER_OPTIONS.includes(value)) {
    errors.push({
      field: 'weather',
      message: `Must be one of: ${WEATHER_OPTIONS.join(', ')}.`,
    });
    return fallback;
  }
  return value;
}

function parseIntInRange(value, field, min, max, fallback, errors) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    errors.push({ field, message: `Must be an integer from ${min} to ${max}.` });
    return fallback;
  }
  return value;
}

function ensurePlainObject(body, allowedFields) {
  if (body === undefined) return {};
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
  }
  const errors = [];
  for (const key of Object.keys(body)) {
    if (!allowedFields.includes(key)) {
      errors.push({
        field: key,
        message: `Unknown field. Allowed fields: ${allowedFields.join(', ')}.`,
      });
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);
  return body;
}

function pickNaturalWeather(random) {
  const r = random();
  if (r < 0.7) return 'sunny';
  if (r < 0.9) return 'partly_cloudy';
  return 'overcast';
}

/**
 * Automatic background smart-meter telemetry engine.
 * Persists strictly through `readingsService.createReading`, guaranteeing:
 * - Every generated reading enters as `unverified` (`verified_by = null`, `verified_at = null`).
 * - Consumers always record `0.000 kWh` generation with `batteryStateOfChargePct = null`.
 * - Operators and suspended accounts never receive meter readings.
 * - Honors zone `gridStatus` and `smart_meters.meterStatus` (`maintenance`/`faulty` -> `0.000 kWh`).
 * - Works identically in `DATA_SOURCE=mock` and `DATA_SOURCE=mysql`.
 * - NEVER auto-starts timers when `nodeEnv === 'test'`.
 */
export function createSimulatorService({
  repository,
  readingsService,
  operationsRepository = null,
  nodeEnv = 'development',
  clock = () => new Date(),
  logger = console,
  random = Math.random,
}) {
  let bootTimer = null;
  let timer = null;
  let tickInFlight = false;

  const state = {
    running: false,
    intervalSec: DEFAULT_INTERVAL_SEC,
    weather: 'sunny',
    solarHour: DEFAULT_SOLAR_HOUR,
    maxTicks: DEFAULT_MAX_TICKS,
    ticksCompleted: 0,
    totalReadingsGenerated: 0,
    lastTickAt: null,
    stoppedReason: null,
  };

  // Tracks last generated reading timestamp (ms) and battery SoC per participant.
  const lastTimestampMsByParticipant = new Map();
  const lastBatterySocByParticipant = new Map();

  function sourceMeta() {
    return {
      dataSource: repository.dataSource,
      isDemoData: repository.isDemoData,
    };
  }

  function clearTimers() {
    if (bootTimer !== null) {
      clearTimeout(bootTimer);
      bootTimer = null;
    }
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function snapshot() {
    return {
      running: state.running,
      intervalSec: state.intervalSec,
      weather: state.weather,
      currentSolarHour: state.solarHour,
      solarHour: state.solarHour,
      maxTicks: state.maxTicks,
      ticksCompleted: state.ticksCompleted,
      totalReadingsGenerated: state.totalReadingsGenerated,
      lastTickAt: state.lastTickAt,
      stoppedReason: state.stoppedReason,
    };
  }

  async function resolvePreviousBatterySoc(participant) {
    if (participant.role !== 'prosumer') return null;
    if (lastBatterySocByParticipant.has(participant.id)) {
      return lastBatterySocByParticipant.get(participant.id);
    }
    try {
      const latest = await repository.findReadings({
        participantId: participant.id,
        page: 1,
        limit: 1,
      });
      const soc = latest?.items?.[0]?.batteryStateOfChargePct;
      if (typeof soc === 'number' && Number.isFinite(soc)) {
        lastBatterySocByParticipant.set(participant.id, soc);
        return soc;
      }
    } catch {
      // Fall back to deterministic model seed if lookup fails.
    }
    return null;
  }

  // Always returns a UTC millisecond timestamp strictly <= now and distinct
  // from prior readings created for this participant (steps backward on collision).
  function initialCandidateMs(participantId) {
    const nowSecMs = Math.floor(clock().getTime() / 1000) * 1000;
    const prevMs = lastTimestampMsByParticipant.get(participantId);
    if (prevMs !== undefined && nowSecMs <= prevMs) {
      return prevMs - 1000;
    }
    return nowSecMs;
  }

  async function persistUniqueReading({ participant, sample, preferredCandidateMs = null }) {
    let candidateMs = preferredCandidateMs ?? initialCandidateMs(participant.id);

    for (let attempt = 0; attempt < MAX_COLLISION_RETRIES; attempt += 1) {
      const recordedAt = new Date(candidateMs).toISOString();
      try {
        const result = await readingsService.createReading(
          {
            participantId: participant.id,
            recordedAt,
            generatedKwh: sample.generatedKwh,
            consumedKwh: sample.consumedKwh,
            batteryStateOfChargePct: sample.batteryStateOfChargePct,
          },
          participant,
        );
        lastTimestampMsByParticipant.set(participant.id, candidateMs);
        if (sample.batteryStateOfChargePct !== null) {
          lastBatterySocByParticipant.set(participant.id, sample.batteryStateOfChargePct);
        }
        return result.data;
      } catch (err) {
        if (
          err instanceof ConflictError ||
          err?.code === 'CONFLICT' ||
          err?.code === 'ER_DUP_ENTRY' ||
          err?.errno === 1062 ||
          err?.status === 409
        ) {
          candidateMs -= 1000;
          continue;
        }
        throw err;
      }
    }

    return null;
  }

  function stopInternal(reason = 'stopped') {
    clearTimers();
    const wasRunning = state.running;
    state.running = false;
    if (wasRunning) {
      state.stoppedReason = reason;
    }
  }

  async function runGridTick(rawOptions = {}, { varyWeather = false } = {}) {
    const tickAtDate = clock();
    const tickAt = tickAtDate.toISOString();
    const dhakaParts = getDhakaTimeParts(tickAtDate);
    const derivedDhakaHour = dhakaParts ? dhakaParts.hour : state.solarHour;
    const body = ensurePlainObject(rawOptions, ['weather', 'solarHour']);
    const errors = [];
    const weather = parseWeather(
      body.weather,
      varyWeather ? pickNaturalWeather(random) : state.weather,
      errors,
    );
    const solarHour = parseIntInRange(body.solarHour, 'solarHour', 0, 23, derivedDhakaHour, errors);
    if (errors.length > 0) throw new ValidationError(errors);

    if (tickInFlight) {
      return {
        data: {
          tickAt: clock().toISOString(),
          solarHour,
          weather,
          createdCount: 0,
          skippedCount: 0,
          readings: [],
          busy: true,
        },
        meta: sourceMeta(),
      };
    }

    tickInFlight = true;
    try {
      const tickAt = clock().toISOString();
      const [zones, participants] = await Promise.all([
        repository.listZones(),
        repository.listParticipants(),
      ]);
      const zoneById = new Map(zones.map((z) => [Number(z.id), z]));

      const eligible = participants.filter(
        (p) =>
          (p.role === 'prosumer' || p.role === 'consumer') &&
          p.isActive !== false &&
          p.isActive !== 0,
      );

      const createdReadings = [];
      let skippedCount = 0;
      const meterByParticipant = new Map();
      if (operationsRepository) {
        const meters = await operationsRepository.listMeters();
        for (const m of meters) meterByParticipant.set(Number(m.participantId), m);
      }

      for (const participant of eligible) {
        const zone = zoneById.get(Number(participant.zoneId));
        const meter = meterByParticipant.get(Number(participant.id)) ?? null;
        const previousBatterySoc = await resolvePreviousBatterySoc(participant);
        const prevMs = lastTimestampMsByParticipant.get(participant.id);
        const candidateMs = initialCandidateMs(participant.id);
        const intervalHours =
          prevMs !== undefined && candidateMs > prevMs
            ? (candidateMs - prevMs) / 3_600_000
            : state.intervalSec / 3600;
        const sample = generateReadingSample({
          participant,
          zone,
          meter,
          recordedAt: new Date(candidateMs).toISOString(),
          solarHour: body.solarHour !== undefined ? solarHour : null,
          intervalHours,
          weather,
          previousBatterySoc,
          supportsIslanding: false,
          random,
        });

        try {
          const saved = await persistUniqueReading({ participant, sample, preferredCandidateMs: candidateMs });
          if (saved) {
            createdReadings.push(saved);
          } else {
            skippedCount += 1;
          }
        } catch (err) {
          skippedCount += 1;
          logger?.error?.(
            `[telemetry] skipped participant #${participant.id}: ${err?.message ?? err}`,
          );
        }
      }

      state.ticksCompleted += 1;
      state.totalReadingsGenerated += createdReadings.length;
      state.lastTickAt = tickAt;
      state.weather = weather;
      state.solarHour = (solarHour + 1) % 24;

      if (state.running && state.ticksCompleted >= state.maxTicks) {
        stopInternal('max_ticks_reached');
      }

      return {
        data: {
          tickAt,
          solarHour,
          weather,
          createdCount: createdReadings.length,
          skippedCount,
          readings: createdReadings,
          nextSolarHour: state.solarHour,
          running: state.running,
          ticksCompleted: state.ticksCompleted,
          totalReadingsGenerated: state.totalReadingsGenerated,
        },
        meta: sourceMeta(),
      };
    } finally {
      tickInFlight = false;
    }
  }

  return {
    getStatus() {
      return {
        data: snapshot(),
        meta: sourceMeta(),
      };
    },

    runGridTick(options = {}) {
      return runGridTick(options, { varyWeather: false });
    },

    async generateForParticipant(actor, rawOptions = {}) {
      if (!actor) {
        throw new AppError(401, 'DEMO_IDENTITY_REQUIRED', 'Choose a demo participant to continue.');
      }
      if (actor.isActive === false || actor.isActive === 0) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated by an operator.');
      }
      if (actor.role === 'operator') {
        throw new AppError(
          403,
          'OPERATOR_NO_METER',
          'Operators do not own smart meters; sign in as a prosumer or consumer.',
        );
      }

      const body = ensurePlainObject(rawOptions, ['weather', 'solarHour']);
      const errors = [];
      const weather = parseWeather(body.weather, state.weather, errors);
      const solarHour = parseIntInRange(body.solarHour, 'solarHour', 0, 23, state.solarHour, errors);
      if (errors.length > 0) throw new ValidationError(errors);

      const participant = await repository.getParticipantById(Number(actor.id));
      if (!participant) {
        throw new AppError(401, 'DEMO_IDENTITY_INVALID', 'The demo participant does not exist.');
      }
      if (participant.isActive === false || participant.isActive === 0) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated by an operator.');
      }
      if (participant.role === 'operator') {
        throw new AppError(
          403,
          'OPERATOR_NO_METER',
          'Operators do not own smart meters; sign in as a prosumer or consumer.',
        );
      }

      const zone = await repository.getZoneById(Number(participant.zoneId));
      const meter = operationsRepository
        ? await operationsRepository.getMeterByParticipantId(Number(participant.id))
        : null;
      const previousBatterySoc = await resolvePreviousBatterySoc(participant);
      const sample = generateReadingSample({
        participant,
        zone,
        meter,
        solarHour,
        weather,
        previousBatterySoc,
        random,
      });

      const saved = await persistUniqueReading({ participant, sample });
      if (!saved) {
        throw new ConflictError('Could not allocate a unique UTC timestamp for this reading. Please retry.');
      }

      return {
        data: {
          reading: saved,
          telemetry: {
            solarHour: sample.solarHour,
            weather: sample.weather,
            gridStatus: sample.gridStatus,
            meterStatus: sample.meterStatus,
          },
        },
        meta: { unit: 'kWh', ...sourceMeta() },
      };
    },

    /**
     * Starts automatic background smart-meter telemetry when the HTTP server boots.
     * Strictly disabled when `nodeEnv === 'test'` or `enabled === false`.
     */
    startAutomaticFeed({
      enabled = nodeEnv !== 'test',
      intervalSec = DEFAULT_INTERVAL_SEC,
      maxTicks = DEFAULT_MAX_TICKS,
      initialDelayMs = DEFAULT_BOOT_DELAY_MS,
    } = {}) {
      if (nodeEnv === 'test' || !enabled) {
        return { data: snapshot(), meta: sourceMeta() };
      }

      clearTimers();

      const clampedInterval = Math.min(
        MAX_INTERVAL_SEC,
        Math.max(MIN_INTERVAL_SEC, Number.parseInt(intervalSec, 10) || DEFAULT_INTERVAL_SEC),
      );
      const clampedMaxTicks = Math.min(
        MAX_ALLOWED_TICKS,
        Math.max(1, Number.parseInt(maxTicks, 10) || DEFAULT_MAX_TICKS),
      );

      state.intervalSec = clampedInterval;
      state.maxTicks = clampedMaxTicks;
      state.stoppedReason = null;
      state.running = true;

      const executeAutoTick = async () => {
        if (!state.running) return;
        try {
          await runGridTick({}, { varyWeather: true });
        } catch (err) {
          logger?.error?.(`[telemetry] automatic tick failed: ${err?.message ?? err}`);
        }
      };

      bootTimer = setTimeout(() => {
        bootTimer = null;
        void executeAutoTick();
      }, Math.max(0, initialDelayMs));
      bootTimer.unref?.();

      timer = setInterval(() => {
        void executeAutoTick();
      }, clampedInterval * 1000);
      timer.unref?.();

      logger?.log?.(
        `[telemetry] Automatic smart-meter feed started (every ${clampedInterval}s, max ${clampedMaxTicks} ticks)`,
      );

      return { data: snapshot(), meta: sourceMeta() };
    },

    shutdown() {
      stopInternal('server_shutdown');
    },
  };
}

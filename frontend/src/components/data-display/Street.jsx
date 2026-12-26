import { motion, useReducedMotion } from 'motion/react';
import { num } from '../../services/liveApi.js';

const NIGHT_STARS = [
  [52, 34],
  [128, 72],
  [214, 26],
  [305, 58],
  [398, 22],
  [471, 80],
  [556, 40],
  [642, 68],
  [716, 24],
  [766, 84],
];

export default function Street({
  hour = 12,
  zones = [],
  summaries,
  zoneSummaries,
  pickedZoneId,
  selectedZoneId,
  onPick,
  onSelectZone,
  onHourChange,
}) {
  const still = useReducedMotion();
  const activeSummaries = summaries ?? zoneSummaries ?? [];
  const activeZoneId = pickedZoneId ?? selectedZoneId ?? '';
  const handlePick = onPick ?? onSelectZone ?? (() => {});
  const isSimulated = hour !== 12;
  const sun = (hour - 6) / 12;
  const day = Math.max(0, Math.sin(sun * Math.PI));
  const isNight = hour < 6 || hour >= 18;
  const isTwilight = !isNight && (hour <= 7 || hour >= 17);
  // Visual-only: 0% solar output after dark (does not alter stored readings).
  const curveFactor = isNight ? 0 : 0.35 + day * 0.65;
  // Sun crosses 06:00-17:59; moon crosses 18:00-05:59.
  const arc = isNight ? ((hour + 6) % 24) / 12 : sun;
  const orbX = 60 + arc * 680;
  const orbY = 92 - Math.sin(arc * Math.PI) * 56;
  const skyPhase = isNight ? 'night' : isTwilight ? 'twilight' : 'day';
  const skyFill = isNight ? '#0f172a' : isTwilight ? '#f2b07a' : '#9fd0f5';

  const items = zones.length
    ? zones
    : activeSummaries.map((s) => ({
        id: s.zoneId ?? s.zone_id ?? s.id,
        name: s.name ?? s.zoneName ?? s.zone_name,
        gridStatus: s.gridStatus ?? s.grid_status ?? 'online',
      }));
  const count = Math.max(1, items.length);
  const span = 680 / count;

  return (
    <div className="street-wrap" role="region" aria-label="Microgrid zone visualization">
      <div className="street-meta">
        <span className="street-meta__title">
          Microgrid Cluster Bus · {items.length} {items.length === 1 ? 'zone' : 'zones'}
        </span>
        <div className="street-meta__controls">
          {onHourChange && (
            <span className="street-mode-toggle" role="group" aria-label="Day or night mode">
              {[
                ['Day', 12, !isNight],
                ['Night', 0, isNight],
              ].map(([name, target, pressed]) => (
                <button
                  key={name}
                  type="button"
                  className={`${pressed ? 'btn-primary' : 'btn-ghost'} sm`}
                  aria-pressed={pressed}
                  onClick={() => onHourChange(target)}
                >
                  {name}
                </button>
              ))}
            </span>
          )}
          <span className={`badge ${isSimulated ? 'warn' : 'info'}`}>
            {isSimulated
              ? `Simulation · ${String(hour).padStart(2, '0')}:00 (${Math.round(curveFactor * 100)}% solar curve)`
              : 'Verified baseline · 12:00 peak curve'}
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 800 330"
        className="street-svg"
        role="group"
        aria-label={`Microgrid zone topology (${skyPhase} view) with online, degraded, and offline states`}
        data-sky-phase={skyPhase}
        style={{ background: skyFill }}
      >
        {isNight &&
          NIGHT_STARS.map(([sx, sy]) => (
            <circle
              key={`${sx}-${sy}`}
              cx={sx}
              cy={sy}
              r="1.6"
              fill="#e2e8f0"
              opacity="0.85"
              data-testid="street-star"
            />
          ))}

        <motion.circle
          key={isNight ? 'moon' : 'sun'}
          r={isNight ? 14 : 18}
          fill={isNight ? '#e2e8f0' : '#ffcc1f'}
          stroke={isNight ? '#cbd5e1' : '#d49a00'}
          strokeWidth="1.5"
          initial={false}
          animate={{ cx: orbX, cy: orbY }}
          transition={still ? { duration: 0 } : { type: 'spring', stiffness: 70, damping: 18 }}
          data-testid="street-orb"
          data-orb={isNight ? 'moon' : 'sun'}
        />

        {/* Flat ground band keeps zone labels and kWh readouts legible in every sky phase */}
        <rect x="0" y="240" width="800" height="90" fill="var(--surface-inset)" />
        <line x1="0" y1="240" x2="800" y2="240" stroke="var(--border)" strokeWidth="1" />

        {/* Shared neighborhood distribution bus */}
        <path d="M40 278H760" stroke="var(--line)" strokeWidth="9" strokeLinecap="round" />
        <path d="M40 278H760" stroke="var(--cyan)" strokeWidth="2" strokeDasharray="8 10" opacity="0.6" />

        {items.map((z, i) => {
          const s = activeSummaries.find((x) => Number(x.zoneId ?? x.zone_id ?? x.id) === Number(z.id)) || {};
          const gen = num(s.generatedKwh ?? s.totalGeneratedKwh ?? s.generated_kwh);
          const use = num(s.consumedKwh ?? s.totalConsumedKwh ?? s.consumed_kwh);
          const participants = num(s.participantCount ?? s.participant_count);
          const net = gen * curveFactor - use;
          const cx = 60 + span * (i + 0.5);
          const x = cx - 58;
          const active = String(activeZoneId) === String(z.id);
          const gridStatus = z.gridStatus ?? z.grid_status ?? 'online';
          const isOffline = gridStatus === 'offline';
          const isDegraded = gridStatus === 'degraded';
          const windowLit = isNight && !isOffline;
          const roofFill = isOffline ? (isNight ? '#334155' : 'var(--line)') : 'var(--surface)';
          const bodyFill = isOffline && isNight ? '#1e293b' : 'var(--surface)';
          const roofStroke = active
            ? isNight ? '#ffcc1f' : 'var(--amber-text)'
            : isOffline
              ? isNight ? '#64748b' : 'var(--line)'
              : isDegraded
                ? isNight ? '#f59e0b' : 'var(--amber)'
                : isNight ? '#7dd3fc' : 'var(--cyan)';
          const bodyStroke = active
            ? isNight ? '#ffcc1f' : 'var(--amber-text)'
            : isOffline
              ? isNight ? '#64748b' : 'color-mix(in srgb, var(--text) 45%, transparent)'
              : isDegraded
                ? isNight ? '#f59e0b' : 'color-mix(in srgb, var(--amber) 58%, transparent)'
                : isNight ? '#94a3b8' : 'color-mix(in srgb, var(--text) 22%, transparent)';
          const flowColor = isOffline ? 'var(--line)' : isDegraded ? 'var(--amber)' : net >= 0 ? 'var(--emerald)' : 'var(--rose)';
          const statusStroke = isOffline ? 'var(--rose)' : isDegraded ? 'var(--amber)' : 'var(--emerald)';
          const statusColor = isOffline ? 'var(--rose-text)' : isDegraded ? 'var(--amber-text)' : 'var(--emerald-text)';
          const label = z.name ?? z.zoneName ?? `Zone #${z.id}`;
          const shortLabel = String(label).length > 22 ? `${String(label).slice(0, 21)}…` : label;

          return (
            <motion.g
              key={z.id}
              className="street-node"
              role="button"
              tabIndex="0"
              aria-label={`${label}, ${gridStatus}, ${isSimulated ? 'simulated ' : 'verified '}net ${net.toFixed(1)} kWh`}
              aria-pressed={active}
              whileHover={still ? undefined : { y: -3 }}
              transition={still ? { duration: 0 } : { type: 'spring', stiffness: 320, damping: 26 }}
              onClick={() => handlePick(active ? '' : String(z.id))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handlePick(active ? '' : String(z.id));
                }
              }}
            >
              {/* Status Pill above rooftop */}
              <rect
                x={cx - 34}
                y={104}
                width="68"
                height="18"
                rx="9"
                fill="var(--surface-inset)"
                stroke={statusStroke}
                strokeWidth="1"
              />
              <text
                x={cx}
                y={116.5}
                textAnchor="middle"
                fill={statusColor}
                fontSize="8.5"
                fontWeight="700"
                fontFamily="Archivo, sans-serif"
              >
                {gridStatus.toUpperCase()}
              </text>

              {/* Rooftop PV Array */}
              <path
                d={`M${x} 178L${cx} 130L${x + 116} 178Z`}
                fill={roofFill}
                stroke={roofStroke}
                strokeWidth={active ? 3 : 1.75}
                strokeDasharray={isDegraded ? '5 3' : undefined}
              />
              <path
                d={`M${x + 28} 154H${x + 88}M${cx} 130V178`}
                stroke={isOffline ? (isNight ? '#64748b' : 'var(--line)') : isDegraded ? 'var(--amber)' : 'var(--cyan)'}
                strokeWidth="1.1"
                opacity={isOffline ? 0.35 : isNight ? 0.35 : 0.35 + day * 0.55}
              />

              {/* Structure Body */}
              <rect
                x={x + 11}
                y="178"
                width="94"
                height="56"
                rx="5"
                fill={bodyFill}
                stroke={bodyStroke}
                strokeWidth={active ? 2.5 : 1.2}
              />
              <motion.rect
                x={x + 44}
                y="198"
                width="28"
                height="36"
                rx="3"
                stroke={windowLit ? '#b47b00' : isNight && isOffline ? '#64748b' : 'var(--border-hi)'}
                strokeWidth="1"
                initial={false}
                animate={{ fill: windowLit ? '#ffcc1f' : isNight && isOffline ? '#475569' : 'var(--line)' }}
                transition={still ? { duration: 0 } : { duration: 0.25 }}
                data-window-lit={windowLit ? 'true' : 'false'}
              />
              {participants > 0 && (
                <text
                  x={cx}
                  y="192"
                  textAnchor="middle"
                  fill={isOffline && isNight ? '#cbd5e1' : 'var(--muted)'}
                  fontSize="8.5"
                  fontFamily="Archivo, sans-serif"
                >
                  {participants} accts
                </text>
              )}

              {/* Feeder Wire */}
              <path
                d={`M${cx} 234V278`}
                stroke={flowColor}
                strokeWidth="2.5"
                strokeDasharray={isDegraded ? '5 4' : undefined}
                opacity={isOffline ? 0.45 : 0.8}
              />
              {!still &&
                !isOffline &&
                [0, 1].map((n) => (
                  <motion.circle
                    key={`${n}-${net >= 0}-${gridStatus}`}
                    cx={cx}
                    r="4"
                    fill={flowColor}
                    initial={{ cy: net >= 0 ? 234 : 278, opacity: 0 }}
                    animate={{ cy: net >= 0 ? 278 : 234, opacity: [0, 1, 0] }}
                    transition={{
                      duration: isDegraded ? 2.1 : 1.35,
                      delay: n * (isDegraded ? 1.0 : 0.65),
                      repeat: Infinity,
                      ease: 'linear',
                    }}
                  />
                ))}

              <text x={cx} y="302" textAnchor="middle" className="street-label">
                {shortLabel}
              </text>
              <text
                x={cx}
                y="318"
                textAnchor="middle"
                fill={isOffline ? 'var(--muted)' : flowColor}
                fontSize="10.5"
                fontFamily="Archivo, sans-serif"
              >
                {isOffline
                  ? 'Feed disconnected'
                  : `${isSimulated ? 'Sim ' : ''}${net >= 0 ? '+' : ''}${net.toFixed(1)} kWh`}
              </text>
            </motion.g>
          );
        })}
      </svg>

      <div className="street-legend" aria-label="Zone state legend">
        <span><i className="legend-dot is-ok" /> Online (green wire = export, red wire = import)</span>
        <span><i className="legend-dot is-warn" /> Degraded (reduced flow)</span>
        <span><i className="legend-dot is-err" /> Offline (disconnected)</span>
        <span className="street-legend__note">
          {isNight
            ? 'Night mode: solar generation shown at 0% (visual only, stored readings unchanged).'
            : isSimulated
              ? 'Solar generation scaled by illustrative time-of-day curve.'
              : 'Showing verified baseline totals at peak noon curve (not live IoT telemetry).'}
        </span>
      </div>
    </div>
  );
}

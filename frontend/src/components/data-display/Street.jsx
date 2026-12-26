import { motion, useReducedMotion } from 'motion/react';
import { num } from '../../services/liveApi.js';

export default function Street({
  hour = 12,
  zones = [],
  summaries,
  zoneSummaries,
  pickedZoneId,
  selectedZoneId,
  onPick,
  onSelectZone,
}) {
  const still = useReducedMotion();
  const activeSummaries = summaries ?? zoneSummaries ?? [];
  const activeZoneId = pickedZoneId ?? selectedZoneId ?? '';
  const handlePick = onPick ?? onSelectZone ?? (() => {});
  const isSimulated = hour !== 12;
  const sun = (hour - 6) / 12;
  const day = Math.max(0, Math.sin(sun * Math.PI));
  const curveFactor = 0.35 + day * 0.65;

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
        <span className={`badge ${isSimulated ? 'warn' : 'info'}`}>
          {isSimulated
            ? `Simulation · ${String(hour).padStart(2, '0')}:00 (${Math.round(curveFactor * 100)}% solar curve)`
            : 'Verified baseline · 12:00 peak curve'}
        </span>
      </div>

      <svg
        viewBox="0 0 800 330"
        className="street-svg"
        role="group"
        aria-label="Microgrid zone topology with online, degraded, and offline states"
        style={{
          background: 'linear-gradient(180deg, var(--sky-top), var(--sky-bottom))',
        }}
      >
        <defs>
          <filter id="solarGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <motion.circle
          r="20"
          fill="#ffcc1f"
          filter="url(#solarGlow)"
          initial={{ cx: 60 + sun * 680, cy: 142 - day * 96, opacity: 0.3 + day * 0.7 }}
          animate={{ cx: 60 + sun * 680, cy: 142 - day * 96, opacity: 0.3 + day * 0.7 }}
          transition={{ type: 'spring', stiffness: 70, damping: 18 }}
        />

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
          const roofStroke = active ? 'var(--amber-text)' : isOffline ? 'var(--line)' : isDegraded ? 'var(--amber)' : 'var(--cyan)';
          const bodyStroke = active
            ? 'var(--amber-text)'
            : isOffline
              ? 'color-mix(in srgb, var(--text) 45%, transparent)'
              : isDegraded
                ? 'color-mix(in srgb, var(--amber) 58%, transparent)'
                : 'color-mix(in srgb, var(--text) 22%, transparent)';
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
              transition={{ type: 'spring', stiffness: 320, damping: 26 }}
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
                fill={isOffline ? 'var(--line)' : 'var(--surface)'}
                stroke={roofStroke}
                strokeWidth={active ? 3 : 1.75}
                strokeDasharray={isDegraded ? '5 3' : undefined}
              />
              <path
                d={`M${x + 28} 154H${x + 88}M${cx} 130V178`}
                stroke={isOffline ? 'var(--line)' : isDegraded ? 'var(--amber)' : 'var(--cyan)'}
                strokeWidth="1.1"
                opacity={isOffline ? 0.35 : 0.35 + day * 0.55}
              />

              {/* Structure Body */}
              <rect
                x={x + 11}
                y="178"
                width="94"
                height="56"
                rx="5"
                fill={isOffline ? 'var(--surface)' : 'var(--surface)'}
                stroke={bodyStroke}
                strokeWidth={active ? 2.5 : 1.2}
              />
              <motion.rect
                x={x + 44}
                y="198"
                width="28"
                height="36"
                rx="3"
                animate={{ fill: isOffline ? 'var(--line)' : day < 0.35 ? 'var(--amber)' : 'var(--line)' }}
                transition={{ duration: 0.3 }}
              />
              {participants > 0 && (
                <text
                  x={cx}
                  y="192"
                  textAnchor="middle"
                  fill="var(--muted)"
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
          {isSimulated
            ? 'Solar generation scaled by illustrative time-of-day curve.'
            : 'Showing verified baseline totals at peak noon curve (not live IoT telemetry).'}
        </span>
      </div>
    </div>
  );
}

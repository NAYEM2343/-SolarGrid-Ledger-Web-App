import { motion, useReducedMotion } from 'motion/react';
import { formatSignedKwh } from '../../features/dashboard/utils/format.js';

const STATUS_COLOR = {
  online: '#22c55e',
  degraded: '#f59e0b',
  offline: '#ef4444',
};

/**
 * Live-data microgrid zone topology strip driven by `/api/zones` and `/api/zones/summary`.
 * Clicking a zone toggles the dashboard zone filter.
 */
export default function Street({
  zones = [],
  zoneSummaries = [],
  selectedZoneId = '',
  onSelectZone = () => {},
}) {
  const prefersReduced = useReducedMotion();

  if (!zones || zones.length === 0) {
    return null;
  }

  const summaryByZone = new Map(
    (zoneSummaries ?? []).map((entry) => [String(entry.zoneId ?? entry.id), entry]),
  );

  const count = zones.length;
  const nodeSpacing = 220;
  const padX = 70;
  const width = Math.max(640, padX * 2 + (count - 1) * nodeSpacing + 120);
  const startX = (width - (count - 1) * nodeSpacing - 120) / 2;
  const busY = 212;

  return (
    <section className="street-panel card" aria-label="Microgrid zone topology">
      <div className="street-panel__head">
        <div>
          <h2 className="street-panel__title">Microgrid topology</h2>
          <p className="street-panel__hint">
            Select a zone node to filter energy totals and meter readings.
          </p>
        </div>
        {selectedZoneId ? (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => onSelectZone('')}
          >
            Show all zones
          </button>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${width} 258`}
        className="street-svg"
        role="group"
        aria-label="Interactive microgrid zones"
      >
        {/* Subtle solar arc */}
        <path
          d={`M ${padX} 74 Q ${width / 2} 10 ${width - padX} 74`}
          fill="none"
          stroke="var(--color-border-strong)"
          strokeDasharray="4 6"
          strokeWidth="1.5"
        />
        <motion.circle
          cx={width / 2}
          cy={42}
          r={14}
          fill="#f59e0b"
          initial={prefersReduced ? false : { opacity: 0.75, scale: 0.9 }}
          animate={prefersReduced ? { opacity: 0.95, scale: 1 } : { opacity: [0.8, 1, 0.8], scale: [0.95, 1.04, 0.95] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* Shared microgrid bus bar */}
        <line
          x1={padX - 18}
          x2={width - padX + 18}
          y1={busY}
          y2={busY}
          stroke="var(--color-border-strong)"
          strokeWidth="4"
          strokeLinecap="round"
        />

        {zones.map((zone, i) => {
          const id = String(zone.id);
          const x = startX + i * nodeSpacing;
          const cx = x + 60;
          const summary = summaryByZone.get(id);
          const net = Number(summary?.surplusKwh ?? 0);
          const isSelected = String(selectedZoneId) === id;
          const isSurplus = net >= 0;
          const flowColor = isSurplus ? '#f59e0b' : '#22d3ee';
          const statusColor = STATUS_COLOR[zone.gridStatus] ?? '#94a3b8';

          const toggle = () => onSelectZone(isSelected ? '' : id);

          return (
            <g
              key={zone.id}
              role="button"
              tabIndex={0}
              className={`street-node${isSelected ? ' is-selected' : ''}`}
              aria-pressed={isSelected}
              aria-label={`${zone.name}, net ${formatSignedKwh(net)} kWh, grid ${zone.gridStatus}`}
              onClick={toggle}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggle();
                }
              }}
            >
              {/* Feeder wire between zone rooftop node and main bus */}
              <line
                x1={cx}
                y1={164}
                x2={cx}
                y2={busY}
                stroke={isSelected ? '#f59e0b' : 'var(--color-border-strong)'}
                strokeWidth="2.5"
              />

              {/* Animated energy flow pulses */}
              {!prefersReduced && [0, 1].map((n) => (
                <motion.circle
                  key={`${zone.id}-${n}-${isSurplus}`}
                  cx={cx}
                  r={3.5}
                  fill={flowColor}
                  initial={{ cy: isSurplus ? 168 : busY - 4, opacity: 0 }}
                  animate={{ cy: isSurplus ? busY - 4 : 168, opacity: [0, 1, 0] }}
                  transition={{
                    duration: 1.6,
                    delay: n * 0.8 + i * 0.15,
                    repeat: Infinity,
                    ease: 'linear',
                  }}
                />
              ))}

              {/* Solar roof triangle */}
              <path
                d={`M ${x + 6} 118 L ${cx} 82 L ${x + 114} 118 Z`}
                fill="var(--color-surface-elevated)"
                stroke={isSelected ? '#f59e0b' : 'var(--color-border-strong)'}
                strokeWidth={isSelected ? 2.5 : 1.5}
                strokeLinejoin="round"
              />
              {/* Panel grid lines */}
              <path
                d={`M ${x + 34} 102 H ${x + 86} M ${cx} 86 V 118`}
                stroke={flowColor}
                strokeOpacity="0.65"
                strokeWidth="1.2"
              />

              {/* Zone body card */}
              <rect
                x={x + 10}
                y={118}
                width={100}
                height={46}
                rx={6}
                fill="var(--color-surface)"
                stroke={isSelected ? '#f59e0b' : 'var(--color-border)'}
                strokeWidth={isSelected ? 2.5 : 1.25}
              />

              {/* Grid status dot */}
              <circle cx={x + 24} cy={135} r={4} fill={statusColor} />
              <text
                x={cx + 5}
                y={139}
                textAnchor="middle"
                fill="var(--color-text-muted)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {zone.gridStatus}
              </text>

              {/* Net surplus readout */}
              <text
                x={cx}
                y={156}
                textAnchor="middle"
                fill={isSurplus ? '#f59e0b' : '#22d3ee'}
                fontSize="11"
                fontWeight="600"
                fontFamily="var(--font-mono)"
              >
                {formatSignedKwh(net)} kWh
              </text>

              {/* Zone label below bus */}
              <text
                x={cx}
                y={238}
                textAnchor="middle"
                fill={isSelected ? 'var(--color-text)' : 'var(--color-text-secondary)'}
                fontSize="12"
                fontWeight={isSelected ? '700' : '600'}
                fontFamily="var(--font-sans)"
              >
                {zone.name}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}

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
  const sun = (hour - 6) / 12;
  const day = Math.max(0, Math.sin(sun * Math.PI));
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
    <div className="street-wrap" role="region" aria-label="Microgrid zone topology">
      <svg
        viewBox="0 0 800 340"
        className="street-svg"
        role="group"
        aria-label="Live microgrid zone topology"
        style={{
          background: `radial-gradient(circle at ${Math.round(8 + sun * 84)}% ${Math.round(
            48 - day * 30,
          )}%, rgba(245,158,11,${0.18 + day * 0.32}), transparent 42%), linear-gradient(180deg, color-mix(in srgb, #1d4ed8 ${
            day * 55
          }%, #070b18) 0%, #0b1122 100%)`,
        }}
      >
        <defs>
          <filter id="solarGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <motion.circle
          r="24"
          fill="#fbbf24"
          filter="url(#solarGlow)"
          initial={{ cx: 60 + sun * 680, cy: 152 - day * 108, opacity: 0.35 + day * 0.65 }}
          animate={{ cx: 60 + sun * 680, cy: 152 - day * 108, opacity: 0.35 + day * 0.65 }}
          transition={{ type: 'spring', stiffness: 65, damping: 16 }}
        />

        {/* Shared Neighborhood DC/AC Microgrid Bus */}
        <path d="M40 292H760" stroke="#1e293b" strokeWidth="10" strokeLinecap="round" />
        <path d="M40 292H760" stroke="#38bdf8" strokeWidth="2.5" strokeDasharray="8 10" opacity="0.7" />

        {items.map((z, i) => {
          const s = activeSummaries.find((x) => Number(x.zoneId ?? x.zone_id ?? x.id) === Number(z.id)) || {};
          const gen = num(s.generatedKwh ?? s.totalGeneratedKwh ?? s.generated_kwh);
          const use = num(s.consumedKwh ?? s.totalConsumedKwh ?? s.consumed_kwh);
          const net = gen * (0.35 + day * 0.65) - use;
          const cx = 60 + span * (i + 0.5);
          const x = cx - 55;
          const active = String(activeZoneId) === String(z.id);
          const offline = (z.gridStatus ?? z.grid_status) === 'offline';
          const flowColor = net >= 0 ? '#10b981' : '#f43f5e';
          const label = z.name ?? z.zoneName ?? `Zone #${z.id}`;

          return (
            <motion.g
              key={z.id}
              className="street-node"
              role="button"
              tabIndex="0"
              aria-label={`${label}, net ${net.toFixed(1)} kWh`}
              aria-pressed={active}
              whileHover={still ? undefined : { y: -4 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              onClick={() => handlePick(active ? '' : String(z.id))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handlePick(active ? '' : String(z.id));
                }
              }}
            >
              {/* Rooftop PV Array */}
              <path
                d={`M${x} 188L${cx} 138L${x + 110} 188Z`}
                fill={offline ? '#334155' : '#0f172a'}
                stroke={active ? '#fbbf24' : '#38bdf8'}
                strokeWidth={active ? 4 : 1.75}
              />
              <path
                d={`M${x + 26} 164H${x + 84}M${cx} 138V188`}
                stroke="#38bdf8"
                strokeWidth="1.2"
                opacity={0.35 + day * 0.65}
              />

              {/* Structure Body */}
              <rect
                x={x + 10}
                y="188"
                width="90"
                height="58"
                rx="4"
                fill="#111827"
                stroke={active ? '#fbbf24' : 'rgba(255,255,255,0.18)'}
                strokeWidth={active ? 2.5 : 1.2}
              />
              <motion.rect
                x={x + 42}
                y="210"
                width="26"
                height="36"
                rx="3"
                animate={{ fill: day < 0.35 ? '#fbbf24' : '#1e293b' }}
                transition={{ duration: 0.35 }}
              />

              {/* Feeder Wire */}
              <path d={`M${cx} 246V292`} stroke={offline ? '#475569' : flowColor} strokeWidth="2.5" opacity="0.7" />
              {!still &&
                !offline &&
                [0, 1, 2].map((n) => (
                  <motion.circle
                    key={`${n}-${net >= 0}`}
                    cx={cx}
                    r="4.5"
                    fill={flowColor}
                    filter="url(#solarGlow)"
                    initial={{ cy: net >= 0 ? 246 : 292, opacity: 0 }}
                    animate={{ cy: net >= 0 ? 292 : 246, opacity: [0, 1, 0] }}
                    transition={{ duration: 1.25, delay: n * 0.4, repeat: Infinity, ease: 'linear' }}
                  />
                ))}

              <text x={cx} y="320" textAnchor="middle" className="street-label">
                {label} ({net >= 0 ? '+' : ''}
                {net.toFixed(1)} kWh)
              </text>
            </motion.g>
          );
        })}
      </svg>
    </div>
  );
}

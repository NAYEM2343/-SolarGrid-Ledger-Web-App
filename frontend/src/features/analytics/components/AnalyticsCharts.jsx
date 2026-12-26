import { credits, num } from '../../../services/liveApi.js';

const W = 560;
const H = 220;
const PAD = { top: 18, right: 16, bottom: 34, left: 48 };
const CW = W - PAD.left - PAD.right;
const CH = H - PAD.top - PAD.bottom;

function pickTickIndices(length, maxTicks = 7) {
  if (length <= maxTicks) return Array.from({ length }, (_, i) => i);
  const step = Math.ceil((length - 1) / (maxTicks - 1));
  const indices = [];
  for (let i = 0; i < length; i += step) indices.push(i);
  if (indices[indices.length - 1] !== length - 1) indices.push(length - 1);
  return indices;
}

function shortLabel(label = '') {
  const s = String(label);
  if (s.startsWith('Week of ')) return s.slice(8, 13);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(5);
  return s;
}

export function EnergyTimeChart({ periods = [] }) {
  if (!periods.length) {
    return <div className="empty-state"><strong>No energy periods</strong><span>Adjust your date range.</span></div>;
  }
  const maxVal = Math.max(
    1,
    ...periods.flatMap((p) => [num(p.generatedKwh), num(p.consumedKwh)]),
  );
  const hasData = periods.some((p) => num(p.generatedKwh) > 0 || num(p.consumedKwh) > 0);
  if (!hasData) {
    return <div className="empty-state"><strong>No verified energy in this window</strong><span>Try a wider date range or another zone.</span></div>;
  }

  const slotW = CW / periods.length;
  const pairW = Math.max(4, Math.min(28, slotW * 0.72));
  const barW = Math.max(2, (pairW - 2) / 2);
  const ticks = new Set(pickTickIndices(periods.length));

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span><i className="legend-swatch" style={{ background: 'var(--amber)' }} /> Generated (kWh)</span>
        <span><i className="legend-swatch" style={{ background: 'var(--cyan)' }} /> Consumed (kWh)</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label="Verified energy generation versus consumption over time in kWh"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = PAD.top + CH * (1 - t);
          return (
            <g key={t}>
              <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y} stroke="color-mix(in srgb, var(--text) 14%, transparent)" strokeWidth="1" />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fill="var(--muted)" fontSize="9.5" fontFamily="Archivo, sans-serif">
                {(maxVal * t).toFixed(maxVal >= 100 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {periods.map((p, i) => {
          const g = num(p.generatedKwh);
          const c = num(p.consumedKwh);
          const cx = PAD.left + slotW * (i + 0.5);
          const gH = (g / maxVal) * CH;
          const cH = (c / maxVal) * CH;
          return (
            <g key={p.periodStart ?? i}>
              <rect
                x={cx - pairW / 2}
                y={PAD.top + CH - gH}
                width={barW}
                height={Math.max(g > 0 ? 1.5 : 0, gH)}
                rx="2"
                fill="var(--amber)"
              >
                <title>{`${p.periodLabel}: Generated ${g.toFixed(2)} kWh`}</title>
              </rect>
              <rect
                x={cx - pairW / 2 + barW + 2}
                y={PAD.top + CH - cH}
                width={barW}
                height={Math.max(c > 0 ? 1.5 : 0, cH)}
                rx="2"
                fill="var(--cyan)"
              >
                <title>{`${p.periodLabel}: Consumed ${c.toFixed(2)} kWh`}</title>
              </rect>
              {ticks.has(i) && (
                <text
                  x={cx}
                  y={H - 10}
                  textAnchor="middle"
                  fill="var(--muted)"
                  fontSize="9.5"
                  fontFamily="Archivo, sans-serif"
                >
                  {shortLabel(p.periodLabel ?? p.periodStart)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function TradeVolumeChart({ periods = [] }) {
  if (!periods.length) {
    return <div className="empty-state"><strong>No trade periods</strong><span>Adjust your date range.</span></div>;
  }
  const hasData = periods.some((p) => num(p.tradedKwh) > 0);
  if (!hasData) {
    return <div className="empty-state"><strong>No completed trades in this window</strong><span>Completed trades will appear by execution period.</span></div>;
  }

  const maxVal = Math.max(1, ...periods.map((p) => num(p.tradedKwh)));
  const slotW = CW / periods.length;
  const barW = Math.max(3, Math.min(30, slotW * 0.62));
  const ticks = new Set(pickTickIndices(periods.length));

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span><i className="legend-swatch" style={{ background: 'var(--emerald)' }} /> Traded Volume (kWh)</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label="Completed peer-to-peer trading volume over time in kWh"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = PAD.top + CH * (1 - t);
          return (
            <g key={t}>
              <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y} stroke="color-mix(in srgb, var(--text) 14%, transparent)" strokeWidth="1" />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fill="var(--muted)" fontSize="9.5" fontFamily="Archivo, sans-serif">
                {(maxVal * t).toFixed(maxVal >= 50 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {periods.map((p, i) => {
          const kwh = num(p.tradedKwh);
          const amt = num(p.settlementAmount);
          const count = num(p.tradeCount);
          const cx = PAD.left + slotW * (i + 0.5);
          const h = (kwh / maxVal) * CH;
          return (
            <g key={p.periodStart ?? i}>
              <rect
                x={cx - barW / 2}
                y={PAD.top + CH - h}
                width={barW}
                height={Math.max(kwh > 0 ? 1.5 : 0, h)}
                rx="2.5"
                fill="var(--emerald)"
              >
                <title>{`${p.periodLabel}: ${kwh.toFixed(3)} kWh · ${count} trade${count === 1 ? '' : 's'} · ${credits(amt)}`}</title>
              </rect>
              {ticks.has(i) && (
                <text
                  x={cx}
                  y={H - 10}
                  textAnchor="middle"
                  fill="var(--muted)"
                  fontSize="9.5"
                  fontFamily="Archivo, sans-serif"
                >
                  {shortLabel(p.periodLabel ?? p.periodStart)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

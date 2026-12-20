import { useId } from 'react';
import { formatNumber } from '../analyticsFormat.js';

function niceCeil(v) {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

/** Grouped bar chart in plain SVG. `series`: [{ key, label }]. Always pair with a table view. */
export default function BarChart({ rows, labelKey, series, unit, summary, formatX = (v) => String(v), height = 260 }) {
  const uid = useId();
  const m = { top: 12, right: 12, bottom: 56, left: 60 };
  const barW = 12;
  const gap = 3;
  const groupW = series.length * barW + (series.length - 1) * gap + 10;
  const width = Math.max(480, m.left + m.right + rows.length * groupW);
  const innerH = height - m.top - m.bottom;

  const values = rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0));
  const maxV = Math.max(0, ...values);
  const minV = Math.min(0, ...values);
  const yMax = maxV > 0 ? niceCeil(maxV) : 1;
  const yMin = minV < 0 ? -niceCeil(-minV) : 0;
  const y = (v) => m.top + (innerH * (yMax - v)) / (yMax - yMin);
  const ticks = Array.from({ length: 5 }, (_, i) => yMin + (i * (yMax - yMin)) / 4);
  const labelStep = Math.ceil(rows.length / 8);

  return (
    <figure className="sgl-chart">
      <ul className="sgl-legend" aria-hidden="true">
        {series.map((s, i) => (
          <li key={s.key}><span className={`sgl-swatch sgl-bar--${i}`} /> {s.label} ({unit})</li>
        ))}
      </ul>
      <div className="sgl-chart-scroll">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          role="img"
          aria-labelledby={`${uid}-t ${uid}-d`}
        >
          <title id={`${uid}-t`}>Bar chart in {unit}</title>
          <desc id={`${uid}-d`}>{summary}</desc>
          {ticks.map((t) => (
            <g key={t}>
              <line className="sgl-grid" x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} />
              <text className="sgl-axis" x={m.left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle">
                {formatNumber(t, 0)}
              </text>
            </g>
          ))}
          <line className="sgl-zero" x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} />
          {rows.map((row, i) => {
            const gx = m.left + i * groupW + 5;
            return (
              <g key={row[labelKey] ?? i}>
                {series.map((s, si) => {
                  const v = Number(row[s.key]) || 0;
                  const top = Math.min(y(v), y(0));
                  return (
                    <rect
                      key={s.key}
                      className={`sgl-bar sgl-bar--${si}`}
                      x={gx + si * (barW + gap)}
                      y={top}
                      width={barW}
                      height={Math.max(Math.abs(y(v) - y(0)), v === 0 ? 0 : 1)}
                    >
                      <title>{`${row[labelKey]}: ${s.label} ${formatNumber(v)} ${unit}`}</title>
                    </rect>
                  );
                })}
                {i % labelStep === 0 && (
                  <text
                    className="sgl-axis"
                    textAnchor="end"
                    transform={`translate(${gx + groupW / 2 - 5}, ${height - m.bottom + 14}) rotate(-35)`}
                  >
                    {formatX(row[labelKey])}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

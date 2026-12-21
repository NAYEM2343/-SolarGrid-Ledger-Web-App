import { GridZoneIcon } from '../../../components/common/Icons.jsx';
import { formatCount, formatKwh, formatSignedKwh } from '../utils/format.js';

const GRID_STATUS = {
  online: { tone: 'positive', dot: '', label: 'Grid online' },
  degraded: { tone: 'warning', dot: 'status-dot--amber', label: 'Grid degraded' },
  offline: { tone: 'negative', dot: 'status-dot--red', label: 'Grid offline' },
};

function surplusWord(value) {
  if (value > 0) return 'surplus';
  if (value < 0) return 'deficit';
  return 'balanced';
}

export default function ZoneSummaryList({ zones }) {
  return (
    <section aria-labelledby="zones-heading">
      <h2 id="zones-heading">Microgrid zones</h2>
      <ul className="zone-grid">
        {zones.map((zone) => {
          const grid = GRID_STATUS[zone.gridStatus] ?? { tone: 'neutral', dot: '', label: zone.gridStatus };
          const totalFlow = Math.max(0, Number(zone.generatedKwh) || 0) + Math.max(0, Number(zone.consumedKwh) || 0);
          const genPct = totalFlow > 0 ? Math.round(((Number(zone.generatedKwh) || 0) / totalFlow) * 100) : 0;
          const conPct = totalFlow > 0 ? 100 - genPct : 0;

          return (
            <li key={zone.zoneId} className="zone-card card">
              <div className="zone-card__header">
                <h3 className="zone-card__title">
                  <GridZoneIcon size={16} className="zone-card__icon" />
                  <span>{zone.name}</span>
                </h3>
                <span className={`badge badge--${grid.tone}`}>
                  <span className={`status-dot ${grid.dot}`} aria-hidden="true" />
                  {grid.label}
                </span>
              </div>
              <p className="zone-card__location">
                {zone.location}. Capacity {formatCount(zone.capacityKw)} kW.
              </p>

              {totalFlow > 0 ? (
                <div>
                  <div className="zone-card__ratio" aria-hidden="true">
                    <div className="zone-card__ratio-gen" style={{ width: `${genPct}%` }} />
                    <div className="zone-card__ratio-con" style={{ width: `${conPct}%` }} />
                  </div>
                  <div className="zone-card__ratio-legend" aria-hidden="true">
                    <span>Gen {genPct}%</span>
                    <span>Load {conPct}%</span>
                  </div>
                </div>
              ) : null}

              <dl className="zone-card__metrics">
                <div>
                  <dt>Participants</dt>
                  <dd>{formatCount(zone.participantCount)}</dd>
                </div>
                <div>
                  <dt>Readings</dt>
                  <dd>{formatCount(zone.readingCount)}</dd>
                </div>
                <div>
                  <dt>Generated (kWh)</dt>
                  <dd>{formatKwh(zone.generatedKwh)}</dd>
                </div>
                <div>
                  <dt>Consumed (kWh)</dt>
                  <dd>{formatKwh(zone.consumedKwh)}</dd>
                </div>
                <div>
                  <dt>Net surplus (kWh)</dt>
                  <dd>
                    {formatSignedKwh(zone.surplusKwh)}{' '}
                    <span className="zone-card__word">({surplusWord(zone.surplusKwh)})</span>
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

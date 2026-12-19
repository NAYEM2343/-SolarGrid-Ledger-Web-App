import { formatCount, formatKwh, formatSignedKwh } from '../utils/format.js';

const GRID_STATUS = {
  online: { tone: 'positive', label: 'Grid online' },
  degraded: { tone: 'warning', label: 'Grid degraded' },
  offline: { tone: 'negative', label: 'Grid offline' },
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
          const grid = GRID_STATUS[zone.gridStatus] ?? { tone: 'neutral', label: zone.gridStatus };
          return (
            <li key={zone.zoneId} className="zone-card card">
              <div className="zone-card__header">
                <h3>{zone.name}</h3>
                <span className={`badge badge--${grid.tone}`}>{grid.label}</span>
              </div>
              <p className="zone-card__location">
                {zone.location}. Capacity {formatCount(zone.capacityKw)} kW.
              </p>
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

import { num } from '../../services/liveApi.js';
import SpotlightCard from '../motion/SpotlightCard.jsx';

const STATUS_META = {
  online: { label: 'Online (grid-connected)', tone: 'ok' },
  degraded: { label: 'Degraded (reduced transfer)', tone: 'warn' },
  offline: { label: 'Offline (islanded)', tone: 'err' },
};

/**
 * Displays the backend-computed, energy-conserving microgrid interval balance
 * for a single electrical zone. Never invents frontend balance math.
 */
export default function MicrogridBalancePanel({ summary, compact = false, capacity = null }) {
  if (!summary) return null;
  const bal = summary.energyBalance;
  const statusInfo = STATUS_META[summary.gridStatus] ?? { label: String(summary.gridStatus ?? 'unknown'), tone: 'muted' };

  const sourcesTotal =
    num(bal?.generationKwh) + num(bal?.gridImportKwh) + num(bal?.batteryDischargeKwh);
  const sinksTotal =
    num(bal?.servedConsumptionKwh) +
    num(bal?.batteryChargeKwh) +
    num(bal?.gridExportKwh) +
    num(bal?.lossesKwh) +
    num(bal?.curtailedKwh);

  return (
    <SpotlightCard
      className="section-card"
      spotlightColor="color-mix(in srgb, var(--cyan) 10%, transparent)"
    >
      <div className="section-head">
        <div>
          <h3>
            {summary.name}
            {summary.location ? ` · ${summary.location}` : ''}
          </h3>
          <p className="field-hint">
            Isolated local microgrid · {summary.supportsIslanding ? 'Islanding capable' : 'Grid-following only'} · {summary.note}
          </p>
        </div>
        <div className="filter-row">
          <span className={`badge ${statusInfo.tone}`}>{statusInfo.label}</span>
          {bal && (
            <span className={`badge ${bal.isBalanced ? 'ok' : 'err'}`}>
              {bal.isBalanced ? 'Balanced (0.000 residual)' : `Residual ${num(bal.balanceResidualKwh).toFixed(3)} kWh`}
            </span>
          )}
        </div>
      </div>

      <div className={`microgrid-specs mono ${compact ? 'is-compact' : ''}`}>
        <div><span>Installed Solar</span><strong>{num(summary.installedSolarKw).toFixed(2)} kW</strong></div>
        <div><span>Feeder Limit</span><strong>{num(summary.distributionCapacityKw).toFixed(1)} kW</strong></div>
        <div><span>Battery Stored</span><strong>{num(summary.estimatedStoredEnergyKwh).toFixed(2)} / {num(summary.batteryCapacityKwh).toFixed(1)} kWh ({num(summary.averageBatterySocPct).toFixed(1)}%)</strong></div>
        <div><span>Import / Export Cap</span><strong>{num(summary.gridImportLimitKw).toFixed(0)} / {num(summary.gridExportLimitKw).toFixed(0)} kW</strong></div>
      </div>

      {bal && (
        <div className="table-scroll" style={{ marginTop: '0.75rem' }}>
          <table>
            <caption className="sr-only">Conserved local energy balance for {summary.name}</caption>
            <thead>
              <tr>
                <th scope="col">Energy sources (kWh)</th>
                <th scope="col" className="num">Value</th>
                <th scope="col">Energy sinks (kWh)</th>
                <th scope="col" className="num">Value</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Local solar generation</td>
                <td className="mono num amber">{num(bal.generationKwh).toFixed(3)}</td>
                <td>Served local consumption</td>
                <td className="mono num cyan">{num(bal.servedConsumptionKwh).toFixed(3)}</td>
              </tr>
              <tr>
                <td>Main grid import</td>
                <td className="mono num">{num(bal.gridImportKwh).toFixed(3)}</td>
                <td>Battery charge</td>
                <td className="mono num">{num(bal.batteryChargeKwh).toFixed(3)}</td>
              </tr>
              <tr>
                <td>Battery discharge</td>
                <td className="mono num">{num(bal.batteryDischargeKwh).toFixed(3)}</td>
                <td>Simulated export / peer allocation</td>
                <td className="mono num emerald">{num(bal.gridExportKwh).toFixed(3)}</td>
              </tr>
              <tr>
                <td className="muted-text">—</td>
                <td className="muted-text num">—</td>
                <td>Distribution losses ({(num(summary.distributionLossRate) * 100).toFixed(0)}%)</td>
                <td className="mono num">{num(bal.lossesKwh).toFixed(3)}</td>
              </tr>
              <tr>
                <td className="muted-text">—</td>
                <td className="muted-text num">—</td>
                <td>Curtailed energy</td>
                <td className="mono num">{num(bal.curtailedKwh).toFixed(3)}</td>
              </tr>
              <tr>
                <td><strong>Total supply</strong></td>
                <td className="mono num"><strong>{sourcesTotal.toFixed(3)} kWh</strong></td>
                <td><strong>Total accounted</strong></td>
                <td className="mono num"><strong>{sinksTotal.toFixed(3)} kWh</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {num(bal?.unmetDemandKwh) > 0 && (
        <p className="msg-err" role="status" style={{ marginTop: '0.6rem' }}>
          Unmet demand (load shedding during islanded deficit): {num(bal.unmetDemandKwh).toFixed(3)} kWh.
        </p>
      )}

      {capacity && (
        <div className="microgrid-specs mono" style={{ marginTop: '0.75rem' }}>
          <div><span>7-Day Verified Surplus</span><strong>{num(capacity.verifiedSurplusKwh).toFixed(3)} kWh</strong></div>
          <div><span>Reserved (Open Listings)</span><strong>{num(capacity.reservedOpenKwh).toFixed(3)} kWh</strong></div>
          <div><span>Allocated (Sold)</span><strong>{Math.max(0, num(capacity.committedKwh) - num(capacity.reservedOpenKwh)).toFixed(3)} kWh</strong></div>
          <div><span>Still Available to Sell</span><strong className="emerald">{num(capacity.availableKwh).toFixed(3)} kWh</strong></div>
        </div>
      )}
    </SpotlightCard>
  );
}

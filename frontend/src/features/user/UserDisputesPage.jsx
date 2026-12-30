import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, credits, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { ScaleIcon, TrashIcon } from '../../components/common/AppIcons.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const STATUS_TONE = {
  open: 'warn',
  under_review: 'info',
  resolved_reversed: 'ok',
  dismissed: 'muted',
};

const STATUS_LABEL = {
  open: 'Open',
  under_review: 'Under Review',
  resolved_reversed: 'Resolved (Reversed)',
  dismissed: 'Dismissed',
};

export default function UserDisputesPage() {
  const { actorId } = useSession();
  const [rows, setRows] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const res = await api.disputes(statusFilter ? { status: statusFilter } : {}, actorId);
      setRows(toList(res));
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const withdraw = async () => {
    if (!pendingDelete || busyId !== null) return;
    setBusyId(pendingDelete.id);
    setErr('');
    setNote('');
    try {
      await api.deleteDispute(pendingDelete.id, actorId);
      setNote(`Dispute #${pendingDelete.id} withdrawn and removed.`);
      setPendingDelete(null);
      await load();
    } catch (e) {
      setErr(e.message);
      setPendingDelete(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="My trade disputes" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              Track disputes involving your trades. Open disputes can be withdrawn anytime before operator review.
            </span>
          </div>
        </div>
        <MagneticTabs
          layoutId="user-dispute-status"
          value={statusFilter}
          onChange={setStatusFilter}
          items={[
            { value: '', label: 'All' },
            { value: 'open', label: 'Open' },
            { value: 'under_review', label: 'Under Review' },
            { value: 'resolved_reversed', label: 'Reversed' },
            { value: 'dismissed', label: 'Dismissed' },
          ]}
        />
      </header>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2 className="btn-with-icon">
              <ScaleIcon size={17} />
              <span>Dispute Cases</span>
            </h2>
            <p>
              To raise a new dispute, open <Link to="/user/ledger" className="amber">My Wallet</Link> and click <strong>Raise Dispute</strong> on an unreversed trade.
            </p>
          </div>
          <span className="badge info">{rows.length} {rows.length === 1 ? 'case' : 'cases'}</span>
        </div>

        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        {loading ? (
          <div className="loading-bar">Loading trade disputes…</div>
        ) : !rows.length ? (
          <div className="empty-state">
            <strong>No disputes found</strong>
            <span>Your settled trades currently have no matching dispute records.</span>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Resident trade disputes</caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Ledger Ref</th>
                  <th scope="col">Counterparties</th>
                  <th scope="col" className="num">Amount</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                  <th scope="col">Resolution</th>
                  <th scope="col">Raised (Dhaka time)</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const canWithdraw = d.status === 'open' && Number(d.raisedBy) === Number(actorId);
                  return (
                    <tr key={d.id}>
                      <td className="mono">#{d.id}</td>
                      <td className="mono">#{d.ledgerId}</td>
                      <td>
                        {d.sellerName ?? '—'} → {d.buyerName ?? '—'}
                        {d.zoneName && <div className="field-hint">{d.zoneName}</div>}
                      </td>
                      <td className="mono num amber">
                        {d.totalCredits != null ? credits(d.totalCredits) : '—'}
                      </td>
                      <td>{d.reason}</td>
                      <td>
                        <span className={`badge ${STATUS_TONE[d.status] ?? 'muted'}`}>
                          {STATUS_LABEL[d.status] ?? d.status}
                        </span>
                      </td>
                      <td className="muted-text">
                        {d.resolutionNote || '—'}
                        {d.reversalLedgerId && (
                          <div className="field-hint mono">Reversal #{d.reversalLedgerId}</div>
                        )}
                      </td>
                      <td className="mono">{formatUtcDateTime(d.createdAt)}</td>
                      <td>
                        {canWithdraw ? (
                          <button
                            type="button"
                            className="btn-danger sm btn-with-icon"
                            disabled={busyId === d.id}
                            onClick={() => setPendingDelete(d)}
                          >
                            <TrashIcon size={13} />
                            <span>Withdraw Dispute</span>
                          </button>
                        ) : (
                          <span className="muted-text mono">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SpotlightCard>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        tone="danger"
        title={`Withdraw dispute #${pendingDelete?.id ?? ''}?`}
        description="This permanently deletes your open dispute record. The underlying trade ledger entry remains unchanged."
        details={
          pendingDelete
            ? [
                ['Ledger Trade', `#${pendingDelete.ledgerId}`],
                ['Amount', pendingDelete.totalCredits != null ? credits(pendingDelete.totalCredits) : '—'],
                ['Quantity', pendingDelete.quantityKwh != null ? `${num(pendingDelete.quantityKwh).toFixed(3)} kWh` : '—'],
              ]
            : []
        }
        confirmLabel="Withdraw Dispute"
        busy={busyId !== null}
        onCancel={() => setPendingDelete(null)}
        onConfirm={withdraw}
      />
    </div>
  );
}

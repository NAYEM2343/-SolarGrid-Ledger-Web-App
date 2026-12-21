import { formatCount, formatDateTimeUtc, formatKwh, formatSignedKwh } from '../utils/format.js';

function NotReported() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">Not reported</span>
    </>
  );
}

export default function ReadingsTable({
  readings,
  total,
  isDemoData,
  actingParticipant = null,
  isOperator = false,
  verifyingId = null,
  deletingId = null,
  onVerify = null,
  onDelete = null,
}) {
  const shown = readings.length;
  const caption = `Recent meter readings, newest first${isDemoData ? ' (demonstration data)' : ''}`;
  const showActionsColumn =
    Boolean(isOperator && onVerify) || Boolean(actingParticipant && onDelete);

  return (
    <section>
      <h2 id="readings-heading">Recent meter readings</h2>
      {/* The scroll wrapper is the one named region here, and is focusable so
          keyboard users can scroll a wide table. */}
      <div className="table-scroll" role="region" aria-labelledby="readings-heading" tabIndex={0}>
        <table className="data-table">
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Recorded (UTC)</th>
              <th scope="col">Participant</th>
              <th scope="col">Zone</th>
              <th scope="col" className="is-numeric">
                Generated (kWh)
              </th>
              <th scope="col" className="is-numeric">
                Consumed (kWh)
              </th>
              <th scope="col" className="is-numeric">
                Net (kWh)
              </th>
              <th scope="col" className="is-numeric">
                Battery (%)
              </th>
              <th scope="col">Verification</th>
              {showActionsColumn ? (
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {readings.map((reading) => {
              const isUnverified = reading.verificationStatus === 'unverified';
              const canVerify = isUnverified && isOperator && Boolean(onVerify);
              const canDelete =
                isUnverified &&
                Boolean(onDelete) &&
                Boolean(actingParticipant) &&
                (isOperator || Number(reading.participantId) === Number(actingParticipant.id));

              return (
                <tr key={reading.id}>
                  <td>
                    <time dateTime={reading.recordedAt}>{formatDateTimeUtc(reading.recordedAt)}</time>
                  </td>
                  <td>
                    {reading.participantName}
                    <br />
                    <span className="table-sub">{reading.participantRole}</span>
                  </td>
                  <td>{reading.zoneName}</td>
                  <td className="is-numeric">{formatKwh(reading.generatedKwh)}</td>
                  <td className="is-numeric">{formatKwh(reading.consumedKwh)}</td>
                  <td className="is-numeric">{formatSignedKwh(reading.netKwh)}</td>
                  <td className="is-numeric">
                    {reading.batteryStateOfChargePct === null ? (
                      <NotReported />
                    ) : (
                      formatCount(reading.batteryStateOfChargePct)
                    )}
                  </td>
                  <td>
                    <span
                      className={`badge badge--${
                        reading.verificationStatus === 'verified' ? 'positive' : 'warning'
                      }`}
                    >
                      {reading.verificationStatus === 'verified' ? 'Verified' : 'Unverified'}
                    </span>
                  </td>
                  {showActionsColumn ? (
                    <td>
                      {canVerify || canDelete ? (
                        <div className="reading-actions">
                          {canVerify ? (
                            <button
                              type="button"
                              className="btn btn--primary btn--sm"
                              disabled={verifyingId === reading.id || deletingId === reading.id}
                              onClick={() => onVerify(reading.id)}
                            >
                              {verifyingId === reading.id ? 'Verifying…' : 'Verify'}
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn--danger btn--sm"
                              disabled={deletingId === reading.id || verifyingId === reading.id}
                              onClick={() => onDelete(reading.id)}
                            >
                              {deletingId === reading.id ? 'Deleting…' : 'Delete'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="table-note">
        {total > shown
          ? `Showing the ${formatCount(shown)} most recent of ${formatCount(total)} readings for these filters.`
          : `Showing all ${formatCount(total)} readings for these filters.`}
      </p>
    </section>
  );
}

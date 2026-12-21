import { useDemoIdentity } from '../context/DemoIdentityContext.jsx';

const ROLE_TONE = {
  prosumer: 'badge--positive',
  consumer: 'badge--info',
  operator: 'badge--warning',
};

export default function DemoIdentityBar() {
  const {
    actingParticipantId,
    actingParticipant,
    availableSurplusKwh,
    setActingParticipantId,
    participants,
    participantsStatus,
    participantsError,
    reloadParticipants,
  } = useDemoIdentity();

  return (
    <section className="identity card" aria-labelledby="identity-heading">
      <div>
        <h2 id="identity-heading" className="identity__title">
          Demo participant
        </h2>
        <p className="identity__text">
          <strong>Demonstration mode: there is no sign-in.</strong> This is not authentication.
          Select who you are acting as (sent via <code>X-Demo-Participant-Id</code>). Server-side
          rules enforce all permissions, balances, and surpluses.
        </p>
      </div>

      {participantsStatus === 'error' ? (
        <div role="alert" className="identity__error">
          <p>Participants could not be loaded: {participantsError?.message}</p>
          <button type="button" className="btn" onClick={reloadParticipants}>
            Try again
          </button>
        </div>
      ) : (
        <div className="field identity__field">
          <label className="field__label" htmlFor="demo-participant">
            Acting as
          </label>
          <select
            id="demo-participant"
            className="field__control"
            value={actingParticipantId}
            disabled={participantsStatus === 'loading'}
            onChange={(event) => setActingParticipantId(event.target.value)}
          >
            <option value="">
              {participantsStatus === 'loading' ? 'Loading participants…' : 'No participant (view only)'}
            </option>
            {participants.map((participant) => (
              <option key={participant.id} value={String(participant.id)}>
                {participant.name} ({participant.role}, {participant.zone.name})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="identity__current" aria-live="polite">
        {actingParticipant ? (
          <div className="identity__metrics">
            <span>
              Acting as <strong>{actingParticipant.name}</strong>, a{' '}
              <span className={`badge ${ROLE_TONE[actingParticipant.role] ?? 'badge--neutral'}`}>
                {actingParticipant.role}
              </span>{' '}
              in {actingParticipant.zone.name}.
            </span>
            <div className="identity__pills">
              {actingParticipant.walletBalance !== undefined ? (
                <span className="identity__pill">
                  Wallet: <strong>{Number(actingParticipant.walletBalance).toFixed(2)} SC</strong>
                </span>
              ) : null}
              {actingParticipant.role === 'prosumer' && availableSurplusKwh !== null ? (
                <span className="identity__pill identity__pill--amber">
                  Available surplus: <strong>{availableSurplusKwh} kWh</strong>
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          'No participant chosen: you can browse, but not create, edit or cancel listings.'
        )}
      </div>
    </section>
  );
}

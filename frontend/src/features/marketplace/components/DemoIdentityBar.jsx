import { useDemoIdentity } from '../context/DemoIdentityContext.jsx';

export default function DemoIdentityBar() {
  const {
    actingParticipantId, actingParticipant, setActingParticipantId,
    participants, participantsStatus, participantsError, reloadParticipants,
  } = useDemoIdentity();

  return (
    <section className="identity card" aria-labelledby="identity-heading">
      <h2 id="identity-heading" className="identity__title">
        Demo participant
      </h2>
      <p className="identity__text">
        <strong>Demonstration mode: there is no sign-in.</strong> Choose who you are pretending to be.
        This is not authentication and anyone can pick anyone. The server only uses your choice to
        check which listings that participant owns and what they are allowed to do.
      </p>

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

      <p className="identity__current" aria-live="polite">
        {actingParticipant
          ? `Acting as ${actingParticipant.name}, a ${actingParticipant.role} in ${actingParticipant.zone.name}.`
          : 'No participant chosen: you can browse, but not create, edit or cancel listings.'}
      </p>
    </section>
  );
}

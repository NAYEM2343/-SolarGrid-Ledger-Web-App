import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import { SAMPLE_ZONES } from '../../../services/sampleZones.js';

/** Read-only preview of the future "record a meter reading" form. Nothing can be submitted. */
export default function RecordReadingPanel() {
  return (
    <Card
      title="Record a meter reading"
      description="Readings can be recorded once the readings API and validation are connected."
    >
      <form onSubmit={(event) => event.preventDefault()} aria-describedby="record-reading-note">
        <fieldset className="plain" disabled>
          <legend className="sr-only">Meter reading details (unavailable)</legend>
          <div className="stack">
            <div className="field">
              <label htmlFor="reading-zone">Zone</label>
              <select id="reading-zone">
                {SAMPLE_ZONES.map((zone) => <option key={zone.id}>{zone.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="reading-generated">Generated (kWh)</label>
              <input id="reading-generated" type="number" min="0" step="0.1" />
            </div>
            <div className="field">
              <label htmlFor="reading-consumed">Consumed (kWh)</label>
              <input id="reading-consumed" type="number" min="0" step="0.1" />
            </div>
            <Button type="submit" describedBy="record-reading-note">Save reading</Button>
          </div>
        </fieldset>
        <p id="record-reading-note" className="field-hint">
          Unavailable: nothing is saved yet. This form is a layout preview only.
        </p>
      </form>
    </Card>
  );
}

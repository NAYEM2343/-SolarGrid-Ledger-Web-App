import Card from '../../../components/common/Card.jsx';
import StateGate from '../../../components/feedback/StateGate.jsx';

/** Shared frame for one analysis: title, plain-language question, state handling, future endpoint. */
export default function AnalyticsSection({ title, question, endpoint, state, rows, empty, children }) {
  return (
    <Card title={title} description={question}>
      <StateGate state={state} isEmpty={rows.length === 0} label={title.toLowerCase()} rows={3} empty={empty}>
        <div className="stack">{children}</div>
      </StateGate>
      <p className="field-hint">When connected: <code>{endpoint}</code></p>
    </Card>
  );
}

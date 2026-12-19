import { DEMO_DATA_EXPLANATION, DEMO_DATA_LABEL } from '../../services/constants.js';
import Badge from './Badge.jsx';

/** Visible label for any area that shows sample data or a local-only demo interaction. */
export default function DemoNotice({ children = DEMO_DATA_EXPLANATION }) {
  return (
    <div className="demo-notice" role="note">
      <Badge tone="demo">{DEMO_DATA_LABEL}</Badge>
      <p>{children}</p>
    </div>
  );
}

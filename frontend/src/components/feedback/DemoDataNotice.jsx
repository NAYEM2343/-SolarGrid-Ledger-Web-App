// Shown whenever the API reports meta.isDemoData = true. Pass children to
// describe what the demonstration data is; the default wording is for
// meter readings (Energy dashboard).
export default function DemoDataNotice({ children }) {
  return (
    <p className="notice notice--info" role="note">
      <strong>Demonstration data.</strong>{' '}
      {children ??
        'These values are seeded sample data from the mock repository. They are not real or live sensor readings.'}
    </p>
  );
}

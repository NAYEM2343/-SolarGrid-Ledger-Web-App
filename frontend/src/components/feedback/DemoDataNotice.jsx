// Shown whenever the API reports meta.isDemoData = true.
export default function DemoDataNotice() {
  return (
    <p className="notice notice--info" role="note">
      <strong>Demonstration data.</strong> These values are seeded sample data from the mock
      repository. They are not real or live sensor readings.
    </p>
  );
}

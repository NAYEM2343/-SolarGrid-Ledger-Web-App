import { useState } from 'react';
import Notice from '../../../components/feedback/Notice.jsx';

// Two-step cancel: a real confirmation, not a browser dialog.
export default function CancelListingPanel({ onConfirm }) {
  const [step, setStep] = useState('idle'); // idle | confirm | working
  const [error, setError] = useState(null);

  async function confirm() {
    setStep('working');
    setError(null);
    try {
      await onConfirm();
    } catch (cancelError) {
      setError(cancelError);
      setStep('confirm');
    }
  }

  if (step === 'idle') {
    return (
      <button type="button" className="btn btn--danger" onClick={() => setStep('confirm')}>
        Cancel listing
      </button>
    );
  }

  return (
    <div className="cancel-panel card" role="group" aria-labelledby="cancel-title">
      <p id="cancel-title" className="cancel-panel__title">
        Cancel this listing?
      </p>
      <p>It will stop being available to buyers. This cannot be undone, but you can create a new listing.</p>
      {error ? (
        <Notice tone="error" title="The listing could not be cancelled">
          <p>{error.message}</p>
        </Notice>
      ) : null}
      <div className="filters__actions">
        <button type="button" className="btn btn--danger" onClick={confirm} disabled={step === 'working'}>
          {step === 'working' ? 'Cancelling…' : 'Yes, cancel listing'}
        </button>
        <button type="button" className="btn" onClick={() => setStep('idle')} disabled={step === 'working'}>
          Keep listing
        </button>
      </div>
    </div>
  );
}

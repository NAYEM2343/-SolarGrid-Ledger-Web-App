import { useState } from 'react';
import Button from '../../../components/common/Button.jsx';
import { formatMoney } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';
import { SAMPLE_SELLERS } from '../services/sampleListings.js';
import { estimateTotal, LISTING_LIMITS, validateListingDraft } from '../services/validateListingDraft.js';

const EMPTY_DRAFT = { sellerId: '', quantityKwh: '', pricePerKwh: '', expiresOn: '' };

function Field({ id, label, error, hint, children }) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${error ? ' field--invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children(describedBy)}
      {hint ? <p id={`${id}-hint`} className="field-hint">{hint}</p> : null}
      {error ? <p id={`${id}-error`} className="field-error">{error}</p> : null}
    </div>
  );
}

/**
 * Local-only draft form. "Check draft" validates in the browser; nothing is
 * stored or sent. "Publish listing" stays disabled until POST /api/listings exists.
 */
export default function NewListingForm() {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [result, setResult] = useState(null);

  const seller = SAMPLE_SELLERS.find((item) => item.id === draft.sellerId);
  const total = estimateTotal(draft);
  const update = (key) => (event) => {
    setDraft({ ...draft, [key]: event.target.value });
    setResult(null);
  };
  const errors = result?.errors ?? {};

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setResult(validateListingDraft(draft));
      }}
    >
      <div className="form-grid">
        <Field id="new-seller" label="Seller" error={errors.sellerId}
          hint={seller ? `Zone: ${zoneName(seller.zoneId)} (taken from the seller's profile)` : 'The zone is taken from the seller\'s profile.'}>
          {(describedBy) => (
            <select id="new-seller" value={draft.sellerId} onChange={update('sellerId')} aria-describedby={describedBy} aria-invalid={Boolean(errors.sellerId)}>
              <option value="">Choose a seller</option>
              {SAMPLE_SELLERS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          )}
        </Field>
        <Field id="new-quantity" label="Energy to sell (kWh)" error={errors.quantityKwh} hint={`Up to ${LISTING_LIMITS.maxQuantityKwh} kWh (preview limit).`}>
          {(describedBy) => (
            <input id="new-quantity" type="number" inputMode="decimal" min="0" step="0.1" value={draft.quantityKwh} onChange={update('quantityKwh')} aria-describedby={describedBy} aria-invalid={Boolean(errors.quantityKwh)} />
          )}
        </Field>
        <Field id="new-price" label="Price per kWh" error={errors.pricePerKwh} hint={`Up to ${LISTING_LIMITS.maxPricePerKwh} (preview limit).`}>
          {(describedBy) => (
            <input id="new-price" type="number" inputMode="decimal" min="0" step="0.01" value={draft.pricePerKwh} onChange={update('pricePerKwh')} aria-describedby={describedBy} aria-invalid={Boolean(errors.pricePerKwh)} />
          )}
        </Field>
        <Field id="new-expiry" label="Expires on" error={errors.expiresOn}>
          {(describedBy) => (
            <input id="new-expiry" type="date" value={draft.expiresOn} onChange={update('expiresOn')} aria-describedby={describedBy} aria-invalid={Boolean(errors.expiresOn)} />
          )}
        </Field>
      </div>

      <p className="text-muted" aria-live="polite">
        {total === null
          ? 'Estimated total appears once quantity and price are valid.'
          : `Estimated total: ${formatMoney(total)} (preview only; the server calculates the real total).`}
      </p>

      {result?.valid ? (
        <p className="notice-success" role="status">Draft passes the preview checks. Nothing was saved or published.</p>
      ) : null}
      {result && !result.valid ? (
        <p className="notice-error" role="alert">Fix the highlighted fields and check the draft again.</p>
      ) : null}

      <div className="form-actions">
        <Button type="submit" variant="secondary">Check draft (demo)</Button>
        <Button disabled describedBy="publish-note">Publish listing</Button>
        <p id="publish-note" className="field-hint">
          Publishing is unavailable until the listings API is connected. Checking a draft runs in your browser only.
        </p>
      </div>
    </form>
  );
}

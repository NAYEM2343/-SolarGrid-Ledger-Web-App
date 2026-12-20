import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Notice from '../../../components/feedback/Notice.jsx';
import {
  buildPayload, fieldErrorsFromApi, latestExpiryDate, previewValue, todayUtc, validateListingForm,
} from '../utils/listingForm.js';
import { formatPrice, PRICE_UNIT } from '../utils/format.js';

const FIELD_IDS = { quantityKwh: 'listing-quantity', pricePerKwh: 'listing-price', expiresOn: 'listing-expiry' };

// Shared by "create" and "edit". `availableKwh` (create only) is the server's
// capacity figure. onSubmit(body) returns a promise; rejections are ApiErrors.
export default function ListingForm({ mode, initialValues, availableKwh, backTo, onSubmit }) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [noChange, setNoChange] = useState(false);
  const formRef = useRef(null);

  const isEdit = mode === 'edit';
  const preview = previewValue(values);
  const serverFields = fieldErrorsFromApi(serverError);
  const allErrors = { ...serverFields.fields, ...errors };

  const update = (key) => (event) => {
    setValues((previous) => ({ ...previous, [key]: event.target.value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
    setNoChange(false);
  };

  async function submit(event) {
    event.preventDefault();
    setServerError(null);
    setNoChange(false);

    const found = validateListingForm(values, { availableKwh: isEdit ? undefined : availableKwh });
    setErrors(found);
    const firstInvalid = Object.keys(found)[0];
    if (firstInvalid) {
      formRef.current?.querySelector(`#${FIELD_IDS[firstInvalid]}`)?.focus();
      return;
    }

    const body = buildPayload(values, { mode, initial: initialValues });
    if (body === null) {
      setNoChange(true);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(body);
    } catch (error) {
      setServerError(error);
      setSubmitting(false);
    }
  }

  const control = (key, label, props, hint) => {
    const errorId = `${FIELD_IDS[key]}-error`;
    const hintId = `${FIELD_IDS[key]}-hint`;
    return (
      <div className="field">
        <label className="field__label" htmlFor={FIELD_IDS[key]}>
          {label}
        </label>
        <input
          id={FIELD_IDS[key]}
          className="field__control"
          value={values[key]}
          onChange={update(key)}
          aria-invalid={allErrors[key] ? 'true' : undefined}
          aria-describedby={[hint ? hintId : null, allErrors[key] ? errorId : null].filter(Boolean).join(' ') || undefined}
          {...props}
        />
        {hint ? (
          <p className="field__hint" id={hintId}>
            {hint}
          </p>
        ) : null}
        {allErrors[key] ? (
          <p className="field__error" id={errorId}>
            {allErrors[key]}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <form className="listing-form card" onSubmit={submit} noValidate ref={formRef} aria-label={isEdit ? 'Edit listing' : 'Create listing'}>
      {serverError ? (
        <Notice tone="error" title={isEdit ? 'The listing could not be updated' : 'The listing could not be created'}>
          <p>{serverError.message}</p>
          {serverFields.other.length > 0 ? (
            <ul>
              {serverFields.other.map((detail, index) => (
                <li key={`${detail.field}-${index}`}>
                  {detail.field ? <strong>{detail.field}: </strong> : null}
                  {detail.message}
                </li>
              ))}
            </ul>
          ) : null}
        </Notice>
      ) : null}
      {noChange ? <Notice tone="warning">Change at least one field before saving.</Notice> : null}

      {control(
        'quantityKwh',
        'Quantity to offer (kWh)',
        { inputMode: 'decimal', autoComplete: 'off' },
        isEdit
          ? 'Up to 3 decimal places. It cannot be lowered to or below what is already sold. Increases are checked against your available surplus by the server.'
          : `Up to 3 decimal places.${availableKwh === undefined ? '' : ` You can offer up to ${availableKwh} kWh.`}`,
      )}
      {control('pricePerKwh', `Price (${PRICE_UNIT} per kWh)`, { inputMode: 'decimal', autoComplete: 'off' }, 'Up to 2 decimal places, from 0.01 to 1000.')}
      {control(
        'expiresOn',
        'Expires at the end of (UTC date)',
        { type: 'date', min: todayUtc(), max: latestExpiryDate() },
        isEdit ? 'Within 30 days from today.' : 'Within 30 days from today. Leave empty for the default of 7 days.',
      )}

      <p className="listing-form__preview" aria-live="polite">
        {preview === null
          ? 'Enter a valid quantity and price to see an estimated value.'
          : `Estimated value: ${formatPrice(preview)} ${PRICE_UNIT}. This is a preview only; the server calculates the final value.`}
      </p>

      <div className="filters__actions">
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create listing'}
        </button>
        <Link to={backTo} className="btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}

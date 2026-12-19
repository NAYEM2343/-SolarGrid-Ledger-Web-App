// `error` is an ApiError (message, code, details[{ field, message }]).
export default function ErrorState({ title = 'Something went wrong', error, onRetry }) {
  const details = Array.isArray(error?.details) ? error.details : [];

  return (
    <div className="state state--error" role="alert">
      <p className="state__title">{title}</p>
      <p className="state__text">{error?.message ?? 'An unexpected error occurred.'}</p>
      {details.length > 0 ? (
        <ul className="state__details">
          {details.map((detail, index) => (
            <li key={`${detail.field ?? 'detail'}-${index}`}>
              {detail.field ? <strong>{detail.field}: </strong> : null}
              {detail.message}
            </li>
          ))}
        </ul>
      ) : null}
      {error?.code ? <p className="state__text">Error code: {error.code}</p> : null}
      {onRetry ? (
        <button type="button" className="btn btn--primary" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

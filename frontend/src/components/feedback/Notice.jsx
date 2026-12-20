// Inline message. tone: "success" | "error" | "info" | "warning".
// Errors use role="alert" (announced immediately); the rest use role="status".
export default function Notice({ tone = 'info', title, children }) {
  return (
    <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title ? <p className="notice__title">{title}</p> : null}
      {children}
    </div>
  );
}

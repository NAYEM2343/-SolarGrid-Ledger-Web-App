import { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CloseIcon } from './AppIcons.jsx';

export default function ConfirmDialog({
  open,
  title,
  description,
  details = [],
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const descId = useId();
  const confirmRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const prevFocused = document.activeElement;
    confirmRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (prevFocused && typeof prevFocused.focus === 'function') prevFocused.focus();
    };
  }, [open, busy, onCancel]);

  const confirmClass =
    tone === 'danger' ? 'btn-danger solid' : tone === 'warning' ? 'btn-primary' : 'btn-primary';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) onCancel?.();
          }}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            className={`modal-card ${tone === 'danger' ? 'is-danger' : ''}`}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="modal-head">
              <h3 id={titleId}>{title}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={onCancel}
                disabled={busy}
                aria-label="Close dialog"
              >
                <CloseIcon size={16} />
              </button>
            </div>
            <p id={descId} className="modal-desc">{description}</p>
            {details.length > 0 && (
              <dl className="modal-details">
                {details.map(([label, value]) => (
                  <div key={label} className="modal-detail-row">
                    <dt>{label}</dt>
                    <dd className="mono">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>
                {cancelLabel}
              </button>
              <button
                ref={confirmRef}
                type="button"
                className={confirmClass}
                onClick={onConfirm}
                disabled={busy}
              >
                {busy ? 'Processing…' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import { motion } from 'motion/react';

/* 21st.dev Segmented Control with Motion.dev shared layoutId spring pill */
export default function MagneticTabs({ items, value, onChange, layoutId = 'seg-pill', className = '' }) {
  return (
    <div className={`seg-tabs ${className}`} role="tablist">
      {items.map((item) => {
        const key = typeof item === 'string' ? item : item.value;
        const label = typeof item === 'string' ? item : item.label;
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            className={`seg-tab ${active ? 'active' : ''}`}
            onClick={() => onChange(key)}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="seg-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              />
            )}
            <span className="seg-label">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

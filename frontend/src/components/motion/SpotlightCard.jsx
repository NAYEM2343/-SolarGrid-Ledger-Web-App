import { forwardRef, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';

/* Subtle pointer-aware surface card for key panels & Bento KPIs */
const SpotlightCard = forwardRef(function SpotlightCard(
  {
    children,
    className = '',
    spotlightColor = 'rgba(245, 158, 11, 0.12)',
    as = 'div',
    ...motionProps
  },
  forwardedRef,
) {
  const still = useReducedMotion();
  const localRef = useRef(null);
  const Comp = motion[as] || motion.div;

  const setRef = (node) => {
    localRef.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  const onMove = (e) => {
    if (still) return;
    const el = localRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    el.style.setProperty('--spot', spotlightColor);
  };

  return (
    <Comp
      ref={setRef}
      onMouseMove={onMove}
      className={`spot-card ${className}`}
      {...motionProps}
    >
      {!still && <div className="spot-glow" aria-hidden="true" />}
      <div className="spot-inner">{children}</div>
    </Comp>
  );
});

export default SpotlightCard;

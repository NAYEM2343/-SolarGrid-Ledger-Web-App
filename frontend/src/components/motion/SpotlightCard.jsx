import { forwardRef } from 'react';
import { motion } from 'motion/react';

/* Plain panel: no pointer glow and no entrance animation */
const SpotlightCard = forwardRef(function SpotlightCard(
  { children, className = '', spotlightColor, as = 'div', ...motionProps },
  ref,
) {
  const Comp = motion[as] || motion.div;
  return (
    <Comp ref={ref} className={`spot-card ${className}`} {...motionProps} initial={false}>
      <div className="spot-inner">{children}</div>
    </Comp>
  );
});

export default SpotlightCard;

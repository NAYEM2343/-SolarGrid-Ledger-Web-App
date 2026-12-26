import { motion, useReducedMotion } from 'motion/react';

/* Subtle ambient microgrid backdrop — restrained & reduced-motion aware */
export default function AuroraCanvas({ variant = 'resident' }) {
  const still = useReducedMotion();
  return (
    <div className={`aurora-bg aurora-${variant}`} aria-hidden="true">
      <div className="aurora-grid" />
      <motion.div
        className="aurora-orb orb-primary"
        animate={still ? undefined : { x: [0, 22, -16, 0], y: [0, -16, 12, 0] }}
        transition={{ duration: 28, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="aurora-orb orb-secondary"
        animate={still ? undefined : { x: [0, -24, 18, 0], y: [0, 18, -14, 0] }}
        transition={{ duration: 34, repeat: Infinity, ease: 'easeInOut' }}
      />
    </div>
  );
}

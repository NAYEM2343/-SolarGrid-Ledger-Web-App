import { motion, useReducedMotion } from 'motion/react';

/* React Bits Aurora-inspired ambient backdrop, hardware-accelerated & reduced-motion aware */
export default function AuroraCanvas() {
  const still = useReducedMotion();
  return (
    <div className="aurora-bg" aria-hidden="true">
      <div className="aurora-grid" />
      <motion.div
        className="aurora-orb orb-amber"
        animate={still ? undefined : { x: [0, 38, -24, 0], y: [0, -28, 22, 0], scale: [1, 1.08, 0.96, 1] }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="aurora-orb orb-emerald"
        animate={still ? undefined : { x: [0, -42, 30, 0], y: [0, 32, -20, 0], scale: [1, 0.94, 1.1, 1] }}
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="aurora-orb orb-cyan"
        animate={still ? undefined : { x: [0, 26, -34, 0], y: [0, 20, -26, 0] }}
        transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
      />
    </div>
  );
}

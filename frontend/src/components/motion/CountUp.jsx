import { useEffect, useState } from 'react';
import { useReducedMotion, useSpring } from 'motion/react';

/* React Bits CountUp powered by Motion.dev spring physics */
export default function CountUp({ value = 0, decimals = 1, prefix = '', suffix = '', format = null }) {
  const still = useReducedMotion();
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const spring = useSpring(target, { stiffness: 110, damping: 20, mass: 0.7 });
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (still) {
      setDisplay(target);
      return undefined;
    }
    spring.set(target);
    const unsub = spring.on('change', (latest) => setDisplay(latest));
    return () => unsub();
  }, [target, spring, still]);

  return (
    <span className="num-tabular">
      {format ? format(display) : `${prefix}${display.toFixed(decimals)}${suffix}`}
    </span>
  );
}

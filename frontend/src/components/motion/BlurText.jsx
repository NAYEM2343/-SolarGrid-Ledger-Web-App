import { motion, useReducedMotion } from 'motion/react';

/* React Bits BlurText-inspired kinetic word reveal built on Motion.dev */
export default function BlurText({ text, as = 'h1', className = '', delay = 0.045 }) {
  const still = useReducedMotion();
  const Tag = as;
  const words = String(text || '').split(' ');

  if (still) {
    return <Tag className={className}>{text}</Tag>;
  }

  return (
    <Tag className={`blur-text ${className}`}>
      {words.map((word, idx) => (
        <motion.span
          key={`${word}-${idx}`}
          className="blur-word"
          initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.48, delay: idx * delay, ease: [0.22, 1, 0.36, 1] }}
        >
          {word}
          {idx < words.length - 1 ? '\u00a0' : ''}
        </motion.span>
      ))}
    </Tag>
  );
}

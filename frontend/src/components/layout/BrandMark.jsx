/** Small solar-cell grid: a 3x3 panel with one lit (amber) cell. Decorative. */
export default function BrandMark({ size = 28 }) {
  const cells = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const lit = row === 0 && col === 2;
      cells.push(
        <rect
          key={`${row}-${col}`}
          x={2 + col * 8}
          y={2 + row * 8}
          width="7"
          height="7"
          rx="1"
          fill={lit ? 'var(--color-accent)' : 'rgba(255,255,255,0.28)'}
        />,
      );
    }
  }
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      {cells}
    </svg>
  );
}

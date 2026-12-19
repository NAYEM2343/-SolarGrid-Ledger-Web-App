import { Link } from 'react-router-dom';

const classes = (variant, size) =>
  `btn btn--${variant}${size === 'small' ? ' btn--small' : ''}`;

/**
 * Native button. When a button cannot act yet, pass `disabled` and point
 * `describedBy` at visible text that explains why.
 */
export default function Button({
  variant = 'primary',
  size = 'medium',
  type = 'button',
  describedBy,
  children,
  ...rest
}) {
  return (
    <button type={type} className={classes(variant, size)} aria-describedby={describedBy} {...rest}>
      {children}
    </button>
  );
}

export function LinkButton({ to, variant = 'primary', size = 'medium', children }) {
  return (
    <Link to={to} className={classes(variant, size)}>
      {children}
    </Link>
  );
}

// Consistent 1.75px-stroke SVG icon set shared across Resident Portal & Admin Console.
const svgProps = (size = 16, className = '') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className: className || undefined,
  'aria-hidden': true,
});

export const SunIcon = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
);

export const BoltIcon = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
  </svg>
);

export const ShieldCheckIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export const CheckIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const AlertTriangleIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m10.29 3.86-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.71-3l-8-14a2 2 0 0 0-3.42 0z" />
    <path d="M12 9v4M12 17h.01" />
  </svg>
);

export const LeafIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z" />
    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
  </svg>
);

export const BatteryIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <rect x="2" y="7" width="16" height="10" rx="2" />
    <path d="M22 11v2" />
    <path d="M6 11v2M10 11v2" />
  </svg>
);

export const ActivityIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
  </svg>
);

export const TrendingUpIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m22 7-8.5 8.5-5-5L2 17" />
    <path d="M16 7h6v6" />
  </svg>
);

export const ArrowRightIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

export const ChevronLeftIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const ChevronRightIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export const CloseIcon = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const MenuIcon = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

export const LogoutIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </svg>
);

export const ClockIcon = ({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const TrashIcon = ({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </svg>
);

export const EditIcon = ({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
  </svg>
);

export const SearchIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.35-4.35" />
  </svg>
);

export const UsersIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

export const GridIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

export const WalletIcon = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2" />
    <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
  </svg>
);

export const InfoIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-4M12 8h.01" />
  </svg>
);

export const PlayIcon = ({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <polygon points="6 4 20 12 6 20 6 4" />
  </svg>
);

export const SquareIcon = ({ size = 13, className }) => (
  <svg {...svgProps(size, className)}>
    <rect x="5" y="5" width="14" height="14" rx="2" />
  </svg>
);

export const RefreshIcon = ({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <path d="M21 3v6h-6" />
  </svg>
);

export const RadioIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="2" />
    <path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14" />
  </svg>
);

export const CloudSunIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.947 12.65a4 4 0 0 0-5.925-4.128" />
    <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
  </svg>
);

export const CpuIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <rect x="9" y="9" width="6" height="6" />
    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
  </svg>
);

export const WrenchIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  </svg>
);

export const AwardIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="8" r="6" />
    <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
  </svg>
);

export const ScaleIcon = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
    <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
    <path d="M7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
  </svg>
);

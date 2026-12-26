# Design System — SolarGrid Ledger

<!-- impeccable:design-schema 1 -->

## Direction & Character

SolarGrid Ledger uses a **dark renewable-energy SaaS & grid-operations terminal** aesthetic built around two visually distinct, harmonized portals sharing one CSS token system ([frontend/src/styles/app.css](frontend/src/styles/app.css)):
- **Resident Portal (`/user/*`):** Deep midnight navy canvas with **Solar Amber (`#f59e0b`)** primary accent and **Emerald (`#10b981`)** for verified surplus and positive grid export.
- **Admin Console (`/admin/*`):** Same navy canvas with a unified **Electric Cyan (`#22d3ee`)** operator accent (used consistently on both `/login`'s Admin tab and `/admin/*` shells, badges, active pills, and focus rings).
- **Semantic Status:** **Rose (`#f43f5e`)** is reserved strictly for errors, destructive actions, offline zones, and `REVERSAL` / reversed ledger states.

## Palette & Tokens

Defined in `:root` inside `frontend/src/styles/app.css` (dark-mode operational palette):

| Role | Value | Usage |
| --- | --- | --- |
| Background | `#070b14` | Primary viewport canvas |
| Elevated Canvas | `#0b1120` | Modal/surface backing |
| Surface | `rgba(14, 22, 38, 0.84)` | Cards, panels, KPI containers |
| Surface Strong | `rgba(11, 18, 32, 0.96)` | Trade preview drawer, dialogs |
| Surface Inset | `rgba(7, 11, 20, 0.68)` | KPI tiles, quote boxes, mobile cards |
| Border / Strong | `rgba(148,163,184,0.14)` / `0.28` | Hairline structural dividers |
| Text / Soft / Muted | `#f1f5f9` / `#cbd5e1` / `#94a3b8` | Hierarchy with strong contrast |
| Solar Amber | `#f59e0b` (`#fbbf24` text) | Resident primary accent, generation |
| Electric Cyan | `#22d3ee` (`#a5f3fc` soft) | Admin Console accent, consumption |
| Emerald | `#10b981` (`#6ee7b7` soft) | Online zones, verified status, traded volume |
| Rose | `#f43f5e` (`#fda4af` soft) | Errors, offline, destructive actions, reversals |

## Typography & Units

- **UI & Headings:** `IBM Plex Sans` (`400`, `500`, `600`, `700`), tight `-0.025em` display tracking, `text-wrap: balance` on `h1`.
- **Measurements & IDs:** `IBM Plex Mono` with `font-variant-numeric: tabular-nums` for `kWh`, `SC`, dates, ledger refs, and hashed participant aliases (`P-XXXXXX`).
- **Standardized Units:** `SC` (demo Solar Credits — never real currency symbols like `৳`), `kWh`, `kW`, and `kg CO₂` (clearly labeled estimate at `0.45 kg / kWh`).

## Components & Responsive Layout

- **Icons:** Unified 1.85px-stroke inline SVG icon set in `frontend/src/components/common/AppIcons.jsx` (zero emoji icons).
- **Shells:** Sticky frosted `UserShell.jsx` and `AdminShell.jsx` with collapsible mobile navigation drawer (`≤ 768px`), skip link, `aria-current="page"`, and shared `formatHealthStatus()` readiness pill.
- **Shared Controls:** `ConfirmDialog.jsx` (Escape-closable accessible `alertdialog`), `Pager.jsx`, `SpotlightCard.jsx`, `BlurText.jsx`, `CountUp.jsx`, `MagneticTabs.jsx`, `AuroraCanvas.jsx`, `Street.jsx` (distinct `online`/`degraded`/`offline` + `SIMULATION` indicator), and `AnalyticsCharts.jsx` (responsive SVG time-series charts).
- **Spacing:** Normal `3rem` bottom padding on `.page-main`; extra bottom clearance (`.has-drawer`) applied **only** while the slide-up trade drawer is active.
- **Breakpoints:** `1024px` (2-column grids, single-column charts/overview groups), `960px` (stacked login), `768px` (mobile nav drawer, ledger table→cards switch, 1-column market), `480px` (single-column KPIs & compact demo rows).

## Motion

Uses `motion/react` v12 wrapped in `<MotionConfig reducedMotion="user">`: restrained ambient drift (`AuroraCanvas`), shared `layoutId` spring navigation/tab pills, subtle card entrance transitions, `useSpring` KPI counters (`CountUp`), and smooth `AnimatePresence` modal/drawer transitions. All animations honor `prefers-reduced-motion: reduce`.

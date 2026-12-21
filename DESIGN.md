# Design System — SolarGrid Ledger

<!-- impeccable:design-schema 1 -->

## Direction & Character

SolarGrid Ledger uses a **precision energy-terminal** visual identity inspired by modern microgrid control rooms and financial trading desks. It pairs a deep midnight-navy operating environment (default dark theme, with an optional crisp daylight light theme for bright classrooms and projectors) with restrained semantic color accents: solar amber for generation, electric cyan for telemetry and active monitoring, controlled emerald for positive surplus and settled trades, and muted red for deficits and errors.

## Palette & Tokens

All tokens live in `frontend/src/styles/tokens.css`. Both dark (default) and light (`[data-theme="light"]`) themes meet WCAG AA (≥ 4.5:1) contrast for body text, labels, and badges.

| Role | Dark Theme (Default) | Light Theme | Usage |
| --- | --- | --- | --- |
| App Canvas | `#080e1a` | `#f2f5f9` | Primary viewport background |
| Shell / Sidebar | `#0b1220` | `#ffffff` | Persistent sidebar and top header |
| Surface | `#10192b` | `#ffffff` | Cards, panels, tables, form containers |
| Surface Elevated | `#162238` | `#f7f9fc` | Hover rows, inset previews, table headers |
| Border | `#243450` | `#d0dae6` | Hairline structural dividers |
| Text Primary | `#edf2f7` | `#0f172a` | Headings, values, primary copy |
| Text Muted | `#94a5be` | `#475569` | Labels, timestamps, secondary hints |
| Solar Amber | `#f5a623` | `#b45309` | Generation, brand mark, primary energy accent |
| Electric Cyan | `#22d3ee` | `#0e7490` | Active telemetry, links, chart series, focus ring |
| Positive / Emerald | `#34d399` | `#047857` | Online status, surplus, verified readings, completed trades |
| Warning / Amber | `#fbbf24` | `#a16207` | Degraded status, unverified readings, cautions |
| Negative / Red | `#f87171` | `#b91c1c` | Offline status, deficits, validation errors, destructive actions |

## Typography

- **UI & Headings:** `IBM Plex Sans` (loaded via Google Fonts with system sans fallback) — authoritative, legible at dense table sizes, with crisp weight hierarchy (`400`, `500`, `600`, `700`).
- **Identifiers & Monospace Data:** `IBM Plex Mono` for trade IDs, hashes, and compact numeric keys.
- **Numerals:** `font-variant-numeric: tabular-nums` enforced on all kWh totals, credit amounts, percentages, timestamps, and table columns.
- **Scale (fixed `rem`):** `--text-xs: 0.75rem`, `--text-sm: 0.875rem`, `--text-md: 0.9375rem`, `--text-lg: 1.125rem`, `--text-xl: 1.375rem`, `--text-2xl: 1.75rem`.

## Layout & Spacing

- **Shell:** Fixed left sidebar (`15.5rem`) on desktop (`≥ 64rem`), sticky compact top bar (`3.5rem`) showing current route title, environment/theme controls, and responsive drawer trigger on tablet/mobile.
- **Spacing scale:** `0.25rem` (`--space-1`) to `3rem` (`--space-7`).
- **Borders & Radii:** Consistent hairline borders (`1px solid var(--color-border)`), crisp restrained radii (`--radius-sm: 6px`, `--radius-md: 10px`, `--radius-lg: 12px`). No one-sided colored stripes on rounded boxes; semantic state is communicated via full subtle tinted borders, dot indicators, and text badges.
- **Elevation:** Flat tonal layering with soft offset shadows (`--shadow-sm`, `--shadow-md`) only on elevated panels and menus.

## Components

Reusable primitives live in `frontend/src/styles/components.css` and `frontend/src/components/`:
- **Navigation:** `AppShell.jsx` (sidebar nav with consistent 1.75px-stroke inline SVG icons, mobile slide-over drawer, theme switcher, skip link).
- **Icons:** `Icons.jsx` (single consistent SVG stroke icon set — zero emojis or Unicode icons).
- **Metrics:** `StatCard.jsx` (label, tabular value, unit, hint, subtle semantic tone tint).
- **Feedback:** `LoadingState.jsx`, `EmptyState.jsx`, `ErrorState.jsx`, `Notice.jsx`, `DemoDataNotice.jsx`.
- **Data:** `.table-scroll` + `.data-table` (sticky headers, subtle hover rows, right-aligned tabular numeric columns, accessible scrollable region), `Pagination.jsx`, `BarChart.jsx`.
- **Badges & Status:** `.badge` pills with optional status dot — always carrying explicit text labels.

## Motion

Restrained state transitions (`150ms–220ms cubic-bezier(0.22, 1, 0.36, 1)`) for navigation hover, theme toggle, drawer slide, focus rings, button feedback, and subtle page entrance. All animations and transitions disable automatically under `@media (prefers-reduced-motion: reduce)`.

## Accessibility

- Skip-to-main-content link, single `<main>` landmark per route, explicit `<nav aria-label>`, `<table caption>`, `<th scope>`, and `aria-current="page"`.
- Always-visible keyboard focus outlines (`:focus-visible`).
- Status and validation states conveyed through text + icon/badge, never color alone.
- Live regions (`role="status"`, `role="alert"`, `aria-live="polite"`) preserved across filters, trades, and data loads.

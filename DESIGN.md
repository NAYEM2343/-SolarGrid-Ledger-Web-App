# Design System: SolarGrid Ledger

Two themes share one layout, chosen in the header (`Day` / `Night`) and saved in the browser. Tokens live at the top of `frontend/src/styles/app.css`.

- **Day** (default): white surfaces, sunflower-yellow header, blue operator accent.
- **Night**: deep slate surfaces, navy header, amber resident accent, cyan operator accent.
- **Type:** System UI font stack (`system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`) everywhere, including form controls and SVG text. Monospace (`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`) is used **only** for access codes.
  - Weights: `400` (regular) and `600` (semibold) only. No `font-stretch` or variable width settings.
  - Sizes: body `16px` (`1rem`) with `1.5` line height; tables and labels at least `14px` (`0.875rem`); no text below `13px` (`0.8125rem`), including text inside scaled SVGs on mobile.
  - Case & tracking: sentence case, no all caps, no custom letter spacing.
  - Numbers: `font-variant-numeric: tabular-nums` everywhere.
- **Shape:** 3 to 6px corners, ruled dividers, no gradients, glows or entrance animations.
- **Brand mark:** `frontend/public/favicon.svg` — pitched rooftop solar panel with one lit yellow cell (`#F2B705`), legible at 16px, paired with per-route page titles (`<Page> | SolarGrid Ledger`).
- **Color meaning:** green is verified or online, amber is pending or degraded, red is errors, offline and reversals. All text meets WCAG AA contrast in both Day and Night themes.

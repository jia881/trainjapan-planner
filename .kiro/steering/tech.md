# Technology Steering: TrainJapan Planner

## Stack & Constraints
- **Build & Runtime**: Vite + React 19 + TypeScript (`strict: true`) + Tailwind CSS + Lucide icons.
- **Testing**: Vitest for fast unit tests of the pure TypeScript routing engine and pass-rule evaluator.
- **Offline Architecture**: Static client-side bundle with a cache-first Service Worker (`public/sw.js`) and `public/manifest.webmanifest` so all pages and timetable assets work offline after initial load.
- **Deployment Target**: GitHub Pages (`base: './'` in `vite.config.ts`) deployed via `.github/workflows/deploy.yml`.

## Engineering Rules
- **Pure Domain Logic**: Keep all routing, transfer-buffer math, and JR Pass fare/surcharge rules in `src/engine/` as pure TypeScript functions with zero DOM/React dependencies.
- **Deterministic Time Representation**: Represent timetable minutes as integer minutes from `00:00` (same-day service window `06:00–22:30`), avoiding timezone or `Date` drift.
- **Data Integrity**: Every save to `src/data/*.json` MUST pass `npm run validate:timetables` (`scripts/validate-timetables.mjs`).
- **Typography & Styling**: Use `tabular-nums` / monospace numerals for all timetable columns and ticket prices; maintain `@media print` rules for clean *Kippu* ticket printing.

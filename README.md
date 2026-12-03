# TrainJapan Planner — Offline *Jikokuhyo* & *Midori-no-Madoguchi* Desk

> **Kiroween 2026 (Resurrection Category)** submission by `jia881`.

**Live demo:** https://jia881.github.io/trainjapan-planner/

## Resurrection Concept
Japan's printed railway timetables (*Jikokuhyo* / 時刻表) and staffed *Midori-no-Madoguchi* (みどりの窓口) planning counters have largely been replaced by cloud navigation apps. Travelers still lose connectivity in mountain tunnels, rural lines, and on flights.

TrainJapan Planner brings back the paper *Jikokuhyo* and the station-master counter as a **100% offline-first PWA** with no backend and no runtime API calls.

## Key Features
- **Offline routing engine**: Deterministic earliest-arrival search over curated corridors (Tokaido, Sanyo, Hokuriku, and Tohoku Shinkansen, Thunderbird, and more).
- **JR Pass checks**: Flags *Nozomi*/*Mizuho* supplement fares, all-reserved *Hayabusa*/*Kagayaki* services, and shows covered-only alternatives.
- **Paper *Jikokuhyo* sheet**: Train columns by station rows with `レ`, `∥`, `指`, `JR`, and `+¥` markers. Clicking a planned leg marks it with a red `○`.
- **Printable *Kippu* slip**: Print-ready layout (`@media print`), with saved trips kept in `localStorage`.
- **Offline mode**: A cache-first Service Worker (`public/sw.js`) and a header indicator that follows `navigator.onLine`.
- **Train Diagram (列車ダイヤ)**: A pure-SVG stringline chart (time across, stations down) with one line per train, dots only where it stops, and your selected leg overlaid in red. Toggle it next to the *Jikokuhyo* sheet. Hover or click a line to inspect it.
- **Tunnel Test (トンネル模擬)**: A header toggle that shows the red "TUNNEL SIGNAL LOST — 100% LOCAL TIMETABLE" banner, `0 API Calls`, and Service Worker status, so you can see the planner keeps working with no signal.
- **Kippu inspection stamp (改札入鋏)**: A visual-only gate stamp and clipper notch on the ticket, with a CSS stamp-drop animation. No audio.
- **URL hash offline sharing**: `Copy Share Link` builds `#plan=ORIGIN~DEST~DEPMINS~PACE~JRFLAG`. Opening that link restores the exact trip with no server.
- **Click-to-plan and pace buttons**: Click a stop time on the *Jikokuhyo* to pick `Plan from here`. The `0.8× / 1.0× / 1.5×` transfer pace buttons re-route immediately.
## Dataset Disclaimer
Curated representative offline reference timetable — not an official timetable or fare source.

The bundled schedules are a fixed sample for deterministic planning and demonstration. They are not live real-time data. The same disclaimer appears in the app header, on the Planner Desk, and on the *Kippu* slip.

## Preset Demos
- **Narita Airport → Kanazawa**: JR Pass covered journey via the Hokuriku Shinkansen.
- **Tokyo → Hakata**: Shows the Nozomi surcharge against a covered-only alternative.
- **Shin-Osaka → Kanazawa via Thunderbird & Hokuriku Shinkansen (Tsuruga Transfer)**: Thunderbird from Shin-Osaka to Tsuruga, then a 15-minute transfer to the Hakutaka to Kanazawa. The Thunderbird runs direct, so there is no Kyoto transfer.

## Offline Verification
Check the app works with no network after the first load.

1. Open the live demo (or run `npm run build && npm run preview` locally) while online.
2. Wait for the page to finish loading and confirm the header shows the online indicator.
3. In DevTools, open **Application → Service Workers** and confirm `sw.js` is activated. Under **Cache Storage**, check that `trainjapan-jikokuhyo-v1` holds `index.html`, `manifest.webmanifest`, `icon.svg`, and the `assets/` files.
4. In DevTools **Network**, set throttling to **Offline**.
5. Reload the page. The app should load from cache. Run a preset demo, click a leg to highlight it on the *Jikokuhyo* sheet, and open the print preview.

The service worker only makes same-origin requests. It contacts no external hosts, map tiles, or APIs.

## Built with Kiro
- **Steering** (`.kiro/steering/`): `product.md`, `tech.md`, and `structure.md` define scope, stack, and quality gates.
- **Specs** (`.kiro/specs/jikokuhyo-offline-planner/`): `requirements.md` (EARS), `design.md`, and `tasks.md`, followed in order during development.
- **Dual agent hooks** (`.kiro/hooks/`): `timetable-integrity.json` runs `npm run validate:timetables` when `src/data/*.json` is saved, and `engine-test-guard.json` runs `npm test` when `src/engine/*.ts` is saved.
- **Phase 2 spec** (`.kiro/specs/resurrection-polish/`): Requirements, design and tasks for the diagram, tunnel test, stamp, sharing and click-to-plan work.

## Property Tests (`fast-check`)
`src/engine/__tests__/properties.test.ts` checks the router and pass rules against an independent brute-force oracle over generated datasets, at 100 runs per property. It covers earliest-arrival optimality, determinism, transfer pace monotonicity, JR Pass decoration, surcharge totals, saved-trip round trips and share-hash encode/decode.
## Development & Verification
```bash
npm install
npm run validate:timetables   # data integrity check
npm run typecheck             # TypeScript strict check
npm test                      # Vitest unit tests
npm run build                 # validation, type check, and Vite bundle
npm run preview               # serve dist/ locally for offline checks
```

## License
[MIT](./LICENSE) © 2026 `jia881`

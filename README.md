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
- **Agent hook** (`.kiro/hooks/timetable-integrity.json`): Runs `npm run validate:timetables` when files are saved, so bad timetable data is caught early.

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

# TrainJapan Planner — Offline *Jikokuhyo* & *Midori-no-Madoguchi* Desk

> **Kiroween 2026 (Resurrection Category)** submission by `jia881`.

## Resurrection Concept
Japan's iconic thick printed railway timetables (*Jikokuhyo* / 時刻表) and staffed *Midori-no-Madoguchi* (みどりの窓口) planning counters have largely been replaced by cloud navigation apps. Yet travelers still lose connectivity inside mountain tunnels, rural lines, and international flights.

**TrainJapan Planner** resurrects the tactile paper *Jikokuhyo* and station-master counter experience as a **100% offline-first PWA** with zero backend or live API dependencies.

*(Background note: Inspired by the author's earlier interactive map project at `trainjapan.me`, rebuilt from scratch during the Kiroween 2026 submission window using Kiro Spec-Driven Development.)*

## Key Features
- **Offline Station-Master Routing Engine**: Deterministic earliest-arrival & pass-aware routing across curated major Japanese rail corridors (Tokaido/Sanyo/Hokuriku/Tohoku Shinkansen, Thunderbird, Hida, Narita Express, Haruka, Fuji Excursion).
- **JR Pass & Surcharge Sanity Checks**: Surfaces *Nozomi*/*Mizuho* supplement rules, all-reserved *Hayabusa*/*Kagayaki* warnings, private-sector surcharges (Fuji Excursion), and realistic transfer buffers.
- **Interactive Paper *Jikokuhyo* Sheet**: Classic vertical train columns × horizontal station rows (`レ`, `∥`, `指`, `JR`, `+¥`) with red clerk grease-pencil (`○`) highlights linked directly from planned itinerary legs.
- **Retro *Kippu* Itinerary Slip**: Printable (`@media print`), savable to local offline pocket (`localStorage`), and exportable as plain text / JSON.
- **True Offline Mode**: Cache-first Service Worker (`public/sw.js`) with live header status reacting to `navigator.onLine`.

> **Dataset Note**: Bundled schedules represent a *curated representative offline reference timetable* for deterministic planning and demonstration, not live real-time telemetry.

## Verifying Offline Mode
1. Open the deployed app (or run `npm run build && npm run preview` locally).
2. Wait for initial load (`OFFLINE DESK READY • 0 API CALLS`).
3. Open Browser DevTools → **Network** → switch throttling to **Offline**.
4. Reload the page and run any preset journey, click a leg to highlight the paper *Jikokuhyo*, and open the print preview.

## Built with Kiro
- **Steering**: `.kiro/steering/{product,tech,structure}.md`
- **Specs (EARS → Design → Tasks)**: `.kiro/specs/jikokuhyo-offline-planner/`
- **Agent Hooks**: `.kiro/hooks/timetable-integrity.json` (`PostFileSave` runs `npm run validate:timetables`)

## Development & Verification
```bash
npm install
npm run validate:timetables
npm test
npm run build
```

## License
[MIT](./LICENSE) © 2026 `jia881`

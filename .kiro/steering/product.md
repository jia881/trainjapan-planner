# Product Steering: TrainJapan Planner

## Vision & Category Alignment (Kiroween 2026 — Resurrection)
TrainJapan Planner resurrects the vanished craft of Japan's thick printed railway timetables (*Jikokuhyo* / 時刻表) and staffed *Midori-no-Madoguchi* (みどりの窓口) station planning counters as a 100% offline-first web application.

Instead of relying on live cloud routing APIs that fail in mountain tunnels, flights, or zero-roaming zones, the app provides deterministic timetable lookup, transfer-buffer planning, JR Pass surcharge verification, and printable retro railway tickets (*Kippu* / 行程案内票) entirely from local data.

## Target Users & Core Value
- Rail travelers in Japan needing reliable offline itinerary checks and JR Pass sanity checks (*Nozomi*/*Mizuho* supplement traps, *Hayabusa*/*Kagayaki* all-reserved warnings, Tsuruga Shinkansen transfer).
- Hackathon judges evaluating authentic Resurrection craft, tactile paper-timetable UX, and Kiro Spec-Driven Development.

## Strict Scope Boundaries
- **Single-feature depth**: Focus exclusively on the offline *Jikokuhyo* timetable sheet, deterministic station-master routing, and printable *Kippu* slip.
- **No backend / No API keys / No map tile bloat**: Zero runtime network requests; all data lives in curated static JSON bundled with a cache-first Service Worker.
- **Honest data framing**: Always label the bundled schedule as a curated representative offline reference timetable, never as live real-time telemetry.

# Requirements: Resurrection Polish (Phase 2)

## Vision

Polish the offline Jikokuhyo planner for the Kiroween 2026 Resurrection category. Phase 2 extends the core routing engine with four interactive milestones:
- **M1**: SVG Train Diagram renderer showing real-time journey progress
- **M2**: Tunnel-resilience test, printable Kippu ticket with inspection stamp, URL hash sharing
- **M3**: Click-to-plan from live timetable grid, 3-button transfer pace switcher
- **M4**: Engine test automation hook, fast-check property verification suite

Each milestone adds visible complexity without network dependencies, reinforcing the "offline first" and "deterministic" principles.

## Glossary (additions to Batch A)

- **TrainDiagram_SVG**: An animated SVG visualization of a Service showing each Station stop, dwell times, and a user's current progress (boarding, traveling, alighting).
- **TunnelTest**: A live route that works without network connectivity: planner computes itinerary, renders UI, and exports a Kippu without touching the web.
- **Kippu_Stamp**: A retro red circular inspection stamp printed on the Kippu ticket (JPY amount or "通常" for normal).
- **ShareHash**: A URL fragment encoding `#plan=ORIGIN~DEST~DEPMINS~PACE~JRFLAG` for one-click plan sharing.
- **JikokuhyoGrid_Click**: Clicking a cell in the timetable grid auto-selects the Service and origin/destination stations, pre-populating the Planner Desk.
- **TransferPace_Button**: A 3-button widget (0.8 / 1.0 / 1.5) for quick switching without manual text input.
- **EngineTestGuard**: A `.kiro/hooks` configuration that runs `npm test` after each `src/engine/*.ts` save to catch regressions.
- **PropertyVerification**: Fast-check property tests covering routing optimality, pace monotonicity, JR Pass decoration, and serialization.

## Requirements

### M1: Train Diagram SVG View

**User Story:** As a railway enthusiast, I want to see each train as an interactive SVG diagram showing dwell times and station stops, so that I can understand the Service structure visually.

#### Acceptance Criteria

1. WHEN the user clicks on a Leg in an Itinerary, THEN the UI SHALL display a full-screen or modal TrainDiagram_SVG for that Leg's Service.
2. THE TrainDiagram_SVG SHALL render, for each Station on the Service, a vertical stack showing the Station name (English and Japanese), dwell time (minutes), and pass-through status (レ or ∥).
3. THE TrainDiagram_SVG SHALL encode the user's boarding and alighting stops with contrasting colors or highlights.
4. THE TrainDiagram_SVG SHALL include a legend explaining the symbols and colors.
5. THE TrainDiagram_SVG SHALL be generated from SVG template strings (no external graphic files) and render within 100ms on a modern laptop.

**Verification:** Manual inspection of a diagram for a sample multi-stop Service and a property test confirming SVG validity.

---

### M2: Tunnel Test + Kippu Stamp + URL Hash Sharing

**User Story:** As a traveler in a mountain tunnel with no connectivity, I want to load a plan from a saved URL hash, print a ticket with an official stamp, and have full confidence the data is offline.

#### Acceptance Criteria

#### M2.1: Tunnel Test (Offline Resilience)

1. GIVEN a fully-loaded browser with the Planner cached, WHEN network connectivity is disabled (browser DevTools offline mode or airplane mode), THE UI SHALL continue to plan routes, render results, and print Kippu without any network requests.
2. THE browser's Service Worker (`public/sw.js`) SHALL intercept all requests and serve cached assets; Network tab in DevTools SHALL show zero external requests during planner operation.
3. WHEN the user plans a route offline, computes surcharges, and exports a Kippu, THE entire flow SHALL complete without an error message or network timeout.

#### M2.2: Kippu Stamp (Print Enhancement)

1. THE Kippu_Slip print layout SHALL include a red circular stamp (SVG or CSS) in the top-right corner bearing the total surcharge (e.g., "¥3000") or the text "通常" (normal) if no surcharge applies.
2. THE Kippu_Slip SHALL render at 100% size on A6 or Hagaki paper (using CSS `@media print`).
3. THE Kippu_Slip print style SHALL suppress the browser UI chrome and render only the ticket content.

#### M2.3: URL Hash Sharing (Bookmarkable Plans)

1. WHEN the user clicks a "Share" button after planning a route, THE UI SHALL generate and display a URL fragment in the form `#plan=ORIGIN_ID~DEST_ID~DEPMINS~PACE~JRFLAG` (e.g., `#plan=STA_TOKYO~STA_KYOTO~480~1~1`).
2. WHEN the user (or a friend) loads or bookmarks the URL with a valid ShareHash fragment, THE Planner_Desk SHALL auto-populate with the encoded request and display the result.
3. THE ShareHash encoding SHALL use the minimum information required; decoded invalid or unknown station IDs SHALL return null and show a friendly error.

**Verification:** Offline DevTools test, manual print inspection with stamp visibility, and unit tests for hash encoding/decoding.

---

### M3: Timetable Click-to-Plan + 3-Button Pace Switcher

**User Story:** As a frequent traveler, I want to click directly on a timetable cell to set my journey and quickly adjust my pace preference without retyping.

#### Acceptance Criteria

#### M3.1: Jikokuhyo Cell Click-to-Plan

1. WHEN the user clicks on any non-pass-through cell in the Jikokuhyo_Grid, THE UI SHALL identify the Service and the boarding Station.
2. THE UI SHALL automatically populate the Planner_Desk with the boarding Service (determining a reachable destination based on cursor position or offering a destination selector).
3. THE user MAY then confirm, adjust, or cancel the resulting plan.

#### M3.2: 3-Button Transfer Pace Switcher

1. THE Planner_Desk SHALL display three labeled buttons: `0.8× (Fast)`, `1.0× (Normal)`, `1.5× (Relaxed)`.
2. WHEN the user clicks one of the three buttons, THE transfer pace SHALL update and THE router SHALL recompute the itinerary in-place.
3. THE UI SHALL visually indicate which pace is currently active (e.g., a filled or outlined button, different background color).
4. WHEN the user changes pace, existing bookmarks (if any) SHALL update their hash to reflect the new pace.

**Verification:** Manual click-and-plan tests and unit tests confirming correct Service and Station identification from grid coordinates.

---

### M4: Engine Test Guard Hook + Fast-Check Property Verification

**User Story:** As a maintainer, I want to prevent regression in the routing engine, so that changes to the router or time utilities are automatically validated against a reference oracle.

#### Acceptance Criteria

#### M4.1: Engine Test Guard Hook

1. `.kiro/hooks/engine-test-guard.json` SHALL define a `PostFileSave` hook that triggers on file save events matching `src/engine/.*\.ts$` (TypeScript files in `src/engine/`).
2. WHEN such a file is saved, THE hook SHALL run `npm test` and display the result to the user.
3. IF `npm test` fails, THE hook SHALL emit a warning and NOT proceed with other post-save actions; the user SHALL address the test failures before continuing.
4. THE hook configuration SHALL be valid JSON and load without errors in Kiro CLI.

#### M4.2: Fast-Check Property Verification

1. THE property test suite in `src/engine/__tests__/properties.test.ts` SHALL run with **at least 100 iterations** per property.
2. EACH property test SHALL be tagged with a comment `// Feature: jikokuhyo-offline-planner, Property N: <title>` and cover one acceptance criterion from Batch A Requirements.
3. THE property tests SHALL include:
   - Property 1: Earliest-arrival search returns a valid, optimal itinerary.
   - Property 3: Routing is deterministic.
   - Property 6: Transfer pace is monotonic in arrival time.
   - Property 7: JR Pass coverage and surcharge decoration matches the rules table.
   - Property 8: Total surcharge equals the sum of leg surcharges.
   - Property 14: Saved Trip serialization round-trips.
   - Plus any new properties added for M1–M3 (e.g., SVG rendering, hash encoding, pace switching).
4. ALL property tests SHALL pass with 100 runs (`{ numRuns: 100 }` in Vitest).
5. WHEN a property test fails, the developer SHALL fix the router or engine code, NOT weaken the test.

**Verification:** Hook configuration validation, property test suite execution, and a sample regression test (e.g., introducing a mock bug in the router and confirming the properties catch it).

---

## Task Flow

Batch B tasks follow this sequence:

1. **M1: Train Diagram SVG** – Add `src/components/TrainDiagram.tsx` and wire click-to-diagram into the Itinerary display.
2. **M2: Tunnel + Stamp + Hash** – Enhance `public/sw.js`, add Kippu print stamp, implement `src/engine/shareHash.ts` encoding/decoding, and add hash-aware routing in `src/App.tsx`.
3. **M3: Grid Click + Pace Buttons** – Add `JikokuhyoGrid` click handlers and a Pace Switcher component; integrate URL hash updates.
4. **M4: Hook + Properties** – Create `.kiro/hooks/engine-test-guard.json`, expand the property test suite, and document test failures.

---

## Verification Gates

Before each milestone is complete:
- `npm run validate:timetables` exits 0
- `npm test` passes all 53+ tests (including 100 property runs per test)
- `npm run build` completes with zero errors
- Manual offline (tunnel) test: DevTools offline mode, no network requests
- Manual print test: Kippu renders correctly on A6 paper with stamp visible


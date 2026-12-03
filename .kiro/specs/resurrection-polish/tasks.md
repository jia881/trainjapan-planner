# Implementation Tasks: Resurrection Polish (Phase 2)

## Overview

Batch B tasks complete the Resurrection craft: interactive SVG diagrams (M1), offline resilience and URL sharing (M2), live timetable interaction (M3), and engine regression testing (M4). All tasks follow the verification gates from the structure steering: `npm run validate:timetables`, `npm test`, and `npm run build` must succeed.

## Batch A Status ✓

- [x] 1. Scaffold the project and tooling
- [x] 2. Implement shared types and time utilities
- [x] 3. Build the curated dataset and validator
- [x] 4. Checkpoint - Data layer verified
- [x] 5. Implement the router
  - [x] 5.1 Create shared test generators and the reference oracle
  - [x] 5.2 Implement `plan` and `validateTransferPace`
  - [x] 5.3 Implement `planCoveredOnly`
  - [x] Property tests and engine tests (53 tests passing)
- [x] 6. Implement JR Pass decoration
- [x] 7. Implement Station Master Notes
- [x] 8. Implement saved-trip serialization
- [x] 9. Implement the UI components
- [x] 10. Implement the offline layer
- [x] 11. Checkpoint - Core planner complete and offline

## Batch B Tasks

### M1: Train Diagram SVG View

- [x] 1.1 Implement `src/components/TrainDiagram.tsx`
  - Delivered as a pure-SVG Marey stringline diagram (time on X, stations on Y, one polyline per train, dots on actual stops only, selected-leg overlay in stamp red with HH:MM badges, hover/click inspector, legend). This supersedes the vertical per-service layout described below.
  - Render a Service as a vertical SVG diagram with station stops, dwell times, and pass-through indicators
  - Highlight boarding and alighting stops with contrasting colors
  - Include a legend explaining symbols (レ, ∥) and colors
  - Render within 100ms on a modern laptop
  - _Requirements: M1.1–M1.5_

- [x] 1.2 Integrate TrainDiagram modal into Itinerary display
  - Delivered as a `Jikokuhyo 時刻表` / `Train Diagram 列車ダイヤ` view toggle in the right panel; selecting a leg overlays it on the diagram. No modal.
  - Add a "View Diagram" button to each Leg in the rendered Itinerary
  - Wire click handler to open the TrainDiagram modal for that Leg's Service
  - Provide a close button or overlay click to dismiss the modal
  - _Requirements: M1.1_

- [ ] 1.3 Write unit tests for TrainDiagram SVG generation
  - Test SVG validity (parseable XML, correct element counts)
  - Test coordinate mapping (station ordering, dwell time display)
  - Test symbol rendering (pass-through レ, reserved 指)
  - _Requirements: M1.5_

### M2: Tunnel Test + Kippu Stamp + URL Hash Sharing

- [x] 2.1 Implement `src/engine/shareHash.ts`
  - Implement `encodePlanHash(req)` → `#plan=ORIGIN~DEST~DEPMINS~PACE~JRFLAG`
  - Implement `decodePlanHash(hash, dataset)` → `PlanRequest | null`
  - Validate origin/destination station IDs, departure range [360, 1350], transfer pace ∈ {0.8, 1.0, 1.5}
  - Reject non-canonical or malformed input (extra fields, unknown stations, fractional departure)
  - _Requirements: M2.3_

- [x] 2.2 Add Unit tests for shareHash encode/decode
  - Property test: round-trip `decodePlanHash(encodePlanHash(req)) === req`
  - Unit test malformed input: wrong prefix, missing/extra fields, unknown stations, out-of-range departure, non-canonical encoding
  - _Requirements: M2.3_

- [ ] 2.3 Enhance `public/sw.js` for cache-first offline resilience
  - Use cache-first strategy: serve from cache if available, fall back to network only if cache miss
  - Pre-cache all bundles, `index.html`, data JSON, CSS, and JS on install
  - Test offline mode (DevTools → Network → Offline) confirms no network requests
  - _Requirements: M2.1_

- [ ] 2.4 Enhance Kippu ticket with red circular stamp
  - Add an SVG-based red circular stamp in the top-right corner
  - Stamp text: total surcharge (e.g., "¥3000") or "通常" if no surcharge
  - Render at correct position and size for A6/Hagaki paper printing
  - Add `@media print` CSS to suppress UI chrome and render ticket only
  - _Requirements: M2.2_

- [ ] 2.5 Integrate URL hash sharing into App
  - Partial: `Copy Share Link` (with a read-only link field and a 2-second `Link Copied!` confirmation) and decode-on-load / `hashchange` are done. An invalid hash silently falls back to Preset Demo 2 with no error message yet.
  - Add a "Share" button next to plan results
  - Display the encoded hash in a text field for copy/paste
  - On app load, check URL hash and auto-populate Planner_Desk if valid hash is present
  - Display friendly error if hash is invalid
  - _Requirements: M2.3_

- [ ] 2.6 Manual tunnel test (offline resilience)
  - Load the planner in a browser
  - Enable DevTools Offline mode (Network tab)
  - Plan a route, compute surcharges, render Kippu, print to PDF
  - Verify Network tab shows zero external requests
  - Verify planner responds normally throughout
  - _Requirements: M2.1_

### M3: Jikokuhyo Cell Click-to-Plan + 3-Button Pace Switcher

- [x] 3.1 Implement `src/components/PaceSwitcher.tsx`
  - Built inline in `PlannerDesk` as three `aria-pressed` segmented buttons (0.8× Brisk 急ぎ, 1.0× Standard 標準, 1.5× Relaxed ゆとり); no separate component file.
  - Render three labeled buttons: `0.8× (Fast)`, `1.0× (Normal)`, `1.5× (Relaxed)`
  - Highlight the currently-active pace button with contrasting background
  - On click, call `onChange(pace)` to update the request and trigger a replan
  - Persist the selected pace to URL hash (if sharing is enabled)
  - _Requirements: M3.2_

- [x] 3.2 Add click handlers to `JikokuhyoGrid`
  - On non-pass-through cell click, extract Service ID and boarding Station ID
  - Auto-populate or offer a destination selector
  - Update Planner_Desk request and trigger a replan
  - Confirm destination selection before replanning (optional UX refinement)
  - _Requirements: M3.1_

- [x] 3.3 Integrate pace switcher into Planner_Desk
  - Replace the manual transfer pace input with the PaceSwitcher component
  - On pace button click, update the request, replan, and re-share the hash
  - Smooth UI transition (no flicker or layout jank)
  - _Requirements: M3.2_

- [ ] 3.4 Write unit tests for click-to-plan and pace switching
  - Partial: `src/App.test.tsx` smoke tests cover pace re-plan, cell click to Plan from here, Tunnel Test, Kippu stamp and the diagram view. URL hash update on pace change is not implemented.
  - Test grid cell click detection and Service/Station extraction
  - Test pace button state changes and re-planning
  - Test URL hash update on pace change
  - _Requirements: M3.1, M3.2_

### M4: Engine Test Guard Hook + Fast-Check Property Verification

- [ ] 4.1 Create `.kiro/hooks/engine-test-guard.json`
  - Define a `PostFileSave` hook matching `src/engine/.*\.ts$`
  - Run `npm test` synchronously on save
  - Display test output; warn on failure
  - Validate JSON structure and test hook loading in Kiro CLI
  - _Requirements: M4.1_

- [ ] 4.2 Expand property test suite in `src/engine/__tests__/properties.test.ts`
  - Run existing properties with **100+ iterations** (`numRuns: 100`)
  - Verify all property tests are tagged with `// Feature: jikokuhyo-offline-planner, Property N: <title>`
  - Confirm properties cover:
    - Property 1: Earliest-arrival search returns a valid, optimal itinerary
    - Property 3: Routing is deterministic
    - Property 6: Transfer pace is monotonic in arrival time
    - Property 7: JR Pass coverage and surcharge decoration matches the rules table
    - Property 8: Total surcharge equals the sum of leg surcharges
    - Property 14: Saved Trip serialization round-trips
  - _Requirements: M4.2_

- [ ] 4.3 (Optional) Add new properties for M1–M3
  - Property 15: TrainDiagram SVG renders valid XML and correct stop ordering
  - Property 16: ShareHash round-trip encode/decode preserves request structure
  - Property 17: Pace switching monotonically affects arrival time
  - _Requirements: M4.2 (if time permits)_

- [ ] 4.4 Verification: Catch a mock regression
  - Intentionally introduce a bug in `src/engine/router.ts` (e.g., skip a transfer check)
  - Save the file and confirm the hook runs `npm test`
  - Verify that at least one property test fails and flags the regression
  - Revert the bug and confirm all tests pass
  - _Requirements: M4.1, M4.2_

- [ ] 4.5 Document property tests in README.md
  - Explain the property testing approach and the reference oracle
  - List each property test, its coverage, and the Requirements it validates
  - Guide users on how to run the full test suite and interpret failures
  - _Requirements: M4.2_

## Verification Gates

Before each milestone is considered complete, run:

1. `npm run validate:timetables` → exit code 0
2. `npm test` → all tests pass (53+ tests including 100+ property runs)
3. `npm run build` → zero TypeScript/Vite errors, `dist/` created

For offline/print/UI milestones:
- Manual smoke test: DevTools offline mode, no network requests
- Manual print test: Kippu renders correctly on A6 paper
- Manual UI test: Click handlers work, pace buttons switch, hash updates

## Success Criteria

- [x] M1 complete: TrainDiagram renders as a stringline view and integrates with the selected leg
- [ ] M2 complete: Tunnel test passes (offline), Kippu prints with stamp, URL hash shares and loads plans
- [ ] M3 complete: Grid cells are clickable and pace buttons re-plan; URL hash does not yet reflect pace
- [ ] M4 complete: Engine test guard hook loads and runs on save, property suite runs 100+ iterations and all pass, mock regression is caught
- [ ] All verification gates pass: validate, test (100 runs), build
- [ ] Manual offline, print, and UI tests confirm expected behavior


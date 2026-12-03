# Implementation Plan: Jikokuhyo Offline Planner

## Overview

The plan follows the layering in design.md: project scaffold, then the data layer and validator, then the pure TypeScript engine (time, router, JR Pass, station-master notes, saved trips), then the React UI, the offline layer, and finally documentation. The language is TypeScript (strict), with Vite, React 19, Tailwind CSS, Vitest, and fast-check.

Verification gates from structure.md apply at every checkpoint: `npm run validate:timetables` exits 0, `npm test` passes, and `npm run build` completes with zero errors. Gates that depend on files not yet created (for example, the build before the UI exists) apply only once those files exist.

Engine code in `src/engine/` must not import React or touch the DOM. Property tests live in `src/engine/__tests__/`, one file per property (`property-N.test.ts`), each tagged `// Feature: jikokuhyo-offline-planner, Property N: <title>` and run with at least 100 iterations.

## Tasks

- [x] 1. Scaffold the project and tooling
  - Create `package.json`, `tsconfig.json` (`strict: true`), `vite.config.ts` (`base: './'`), Tailwind config, `index.html`, `src/main.tsx` and a minimal `src/App.tsx`
  - Add dependencies: react 19, lucide-react, tailwindcss, vitest, fast-check, and React Testing Library with jsdom for component tests
  - Add npm scripts: `dev`, `build`, `test` (`vitest --run`), `validate:timetables` (`node scripts/validate-timetables.mjs`)
  - Make `build` run `validate:timetables` first so invalid data blocks the build
  - _Requirements: 5.1, 5.6, 15.7, 15.8_

- [x] 2. Implement shared types and time utilities
  - [x] 2.1 Create `src/engine/types.ts` and `src/engine/time.ts`
    - Define all interfaces from design.md (Station, Line, Service, StopTime, TransferMatrix, JrPassRules, Dataset, Leg, Itinerary, StationMasterNote, SavedTrip, TransferPace, Minutes)
    - Implement `applyTransferPace` (`Math.ceil(base * pace)`) and `formatHHMM`
    - _Requirements: 6.8, 7.1, 7.2_

  - [ ]* 2.2 Write property test for transfer pace scaling
    - **Property 4: Transfer pace scaling matches the rounding formula**
    - **Validates: Requirements 7.2**

- [x] 3. Build the curated dataset and validator
  - [x] 3.1 Author `src/data/stations.json` and `src/data/lines.json`
    - 8 lines, 30 to 40 stations, each with id, English name, and Japanese name; lines list ordered station ids
    - Frame the data as a curated representative reference timetable
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x] 3.2 Author `src/data/services.json`, `src/data/transfers.json`, and `src/data/jr-pass-rules.json`
    - 90 to 110 services with non-decreasing minute times inside the 06:00–22:30 window, stops ordered per line direction, at least one Up and one Down service per line
    - Include `passThrough` stops and `reservedSeatOnly` services so the レ and 指 symbols can render
    - Include at least one service each of Nozomi, Hikari, Mizuho, and Sakura
    - Transfer entries for every multi-line station and same-line defaults; pass rules for every train type (Nozomi and Mizuho not covered with surcharge > 0, Hikari and Sakura covered)
    - Include data that supports the three Preset Demos, with at least one demo having a not-covered leg and one with a tight connection
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5, 11.5_

  - [x] 3.3 Implement `scripts/validate-timetables.mjs`
    - Check Requirements 1 to 4 rules; no network access
    - On a violation print file name, record id, and description, then exit non-zero; otherwise exit 0
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ]* 3.4 Write unit tests for the validator
    - Run the validator against small valid and invalid fixture datasets and assert exit codes and message contents
    - _Requirements: 5.2, 5.3_

  - [x] 3.5 Wire validation into the hook and CI
    - Confirm `.kiro/hooks/timetable-integrity.json` runs `npm run validate:timetables` when files under `src/data/` are saved
    - Ensure `.github/workflows/deploy.yml` runs `npm run validate:timetables`, then tests, before `npm run build`
    - _Requirements: 5.5, 5.6_

- [x] 4. Checkpoint - Data layer verified
  - Run `npm run validate:timetables` and `npm test`; both must pass. Ask the user if questions arise.

- [x] 5. Implement the router
  - [ ]* 5.1 Create shared test generators and the reference oracle (skipped along with optional property tests)
    - In `src/engine/__tests__/generators.ts`, add bounded schema-valid generators for Dataset, PlanRequest, TransferPace, Itinerary, and SavedTrip
    - Add a simple brute-force earliest-arrival reference search (with an option to restrict to covered services) for model-based tests
    - _Requirements: 6.1, 6.2, 6.3, 8.4_

  - [x] 5.2 Implement `plan` and `validateTransferPace` in `src/engine/router.ts`
    - Earliest-arrival search honoring departure time, paced minimum transfer times, same-line and cross-line transfer rules
    - Return `same-station`, `no-route`, or `itinerary`, and an error naming an invalid pace
    - Deterministic tie-breaking so identical inputs give identical results
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 7.1, 7.2, 7.3_

  - [x] 5.3 Implement `planCoveredOnly` in `src/engine/router.ts`
    - Rerun the same search restricted to JR-Pass-covered services; return `no-route` when none exists
    - _Requirements: 8.4, 8.6_

  - [ ]* 5.4 Write property test for earliest-arrival optimality
    - **Property 1: Earliest-arrival search returns a valid, optimal itinerary**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4**

  - [ ]* 5.5 Write property test for same-station requests
    - **Property 2: Identical origin and destination yield an empty itinerary**
    - **Validates: Requirements 6.5**

  - [ ]* 5.6 Write property test for determinism
    - **Property 3: Routing is deterministic**
    - **Validates: Requirements 6.7**

  - [ ]* 5.7 Write property test for invalid pace rejection
    - **Property 5: Invalid transfer pace values are rejected**
    - **Validates: Requirements 7.3**

  - [ ]* 5.8 Write property test for pace monotonicity
    - **Property 6: Transfer pace is monotonic in arrival time**
    - **Validates: Requirements 7.4**

  - [ ]* 5.9 Write property test for the covered-only alternative
    - **Property 9: Covered-only alternative search is valid and complete**
    - **Validates: Requirements 8.4, 8.6**

  - [ ]* 5.10 Write unit tests for the router on the bundled dataset
    - Cover the three Preset Demos, the no-route case, and a tight-connection example
    - _Requirements: 6.4, 11.3, 11.5_

- [x] 6. Implement JR Pass decoration
  - [x] 6.1 Implement `decorateWithPassInfo` in `src/engine/jrPass.ts`
    - Set `covered` and `surcharge` per leg and `totalSurcharge` per itinerary when enabled; leave fields unset and total 0 when disabled
    - _Requirements: 8.1, 8.2, 8.3, 8.5_

  - [ ]* 6.2 Write property test for coverage and surcharge decoration
    - **Property 7: JR Pass coverage and surcharge decoration matches the rules table**
    - **Validates: Requirements 8.1, 8.2**

  - [ ]* 6.3 Write property test for total surcharge
    - **Property 8: Total surcharge equals the sum of leg surcharges**
    - **Validates: Requirements 8.3**

  - [ ]* 6.4 Write property test for disabled JR Pass status
    - **Property 10: Disabling JR Pass zeroes surcharge and omits coverage marking**
    - **Validates: Requirements 8.5**

- [x] 7. Implement Station Master Notes
  - [x] 7.1 Implement `generateNotes` in `src/engine/clerkNotes.ts`
    - One note per leg and one per transfer, with minutes available, a `tightConnection` flag when slack is under 3 minutes above the paced minimum, train type and surcharge for not-covered legs, and English plus Japanese station names
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

  - [ ]* 7.2 Write property test for note structure and transfer timing
    - **Property 11: Station Master Notes mirror itinerary structure and transfer timing**
    - **Validates: Requirements 9.1, 9.2, 9.4**

  - [ ]* 7.3 Write property test for non-covered leg notes
    - **Property 12: Non-covered leg notes disclose train type and surcharge**
    - **Validates: Requirements 9.3**

  - [ ]* 7.4 Write property test for bilingual station names
    - **Property 13: Notes name every mentioned Station bilingually**
    - **Validates: Requirements 9.5**

- [x] 8. Implement saved-trip serialization
  - [x] 8.1 Implement `serializeSavedTrip` and `parseSavedTrips` in `src/engine/savedTrip.ts`
    - Schema validation; return `reset: true` for unparsable or invalid content and list skipped ids for unknown stations
    - _Requirements: 14.5, 14.6, 14.7_

  - [ ]* 8.2 Write property test for serialization round trip
    - **Property 14: Saved Trip serialization round-trips**
    - **Validates: Requirements 14.5**

  - [ ]* 8.3 Write unit tests for `parseSavedTrips`
    - Corrupt JSON, wrong schema, and unknown-station cases
    - _Requirements: 14.6, 14.7_

- [x] 9. Checkpoint - Engine verified
  - Run `npm run validate:timetables` and `npm test`; both must pass. Ask the user if questions arise.

- [x] 10. Build the UI and offline layer
  - [x] 10.1 Add global styles in `src/index.css`
    - Paper theme with serif typeface and ruled lines, `tabular-nums` for times and prices, and `@media print` rules that show only the Kippu slip
    - _Requirements: 10.2, 13.6_

  - [x] 10.2 Implement `src/components/Header.tsx` with the Offline Indicator
    - Initialize from `navigator.onLine`; update on `online` and `offline` events
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5_

  - [x] 10.3 Implement `src/components/JikokuhyoGrid.tsx`
    - Station rows with English and Japanese names, service columns, Up/Down toggle, Legend, レ, ∥, 指, and JR + ¥ surcharge markers, and red ○ markers for a `selectedLeg` prop
    - _Requirements: 10.1, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 12.2, 12.3_

  - [x] 10.4 Implement `src/components/KippuTicket.tsx`
    - Origin and destination in both languages, times, per-leg details, total surcharge when JR Pass is enabled, print button calling `window.print()`, and the dataset disclaimer
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 17.2_

  - [x] 10.5 Implement `src/components/PlannerDesk.tsx`
    - Inputs for origin, destination, time, pace, and JR Pass; exactly 3 Preset Demos; itinerary summary, total surcharge, notes, and clickable legs with selected-leg indication
    - Messages for no route, same origin and destination, and no covered-only alternative; the alternative itinerary display
    - Saved Trips list with save, restore, delete, reset message, skipped-trip message, and localStorage failure handling; the disclaimer
    - _Requirements: 8.4, 8.6, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 12.4, 13.1, 14.1, 14.2, 14.3, 14.4, 14.6, 14.7, 14.8, 17.1, 17.2_

  - [x] 10.6 Wire everything in `src/App.tsx` and `src/main.tsx`
    - Hold plan result, selected leg, and grid line/direction; call `plan`, `decorateWithPassInfo`, `generateNotes`, and `planCoveredOnly`
    - Clicking a leg shows its line and direction in the grid; new submissions clear the selection
    - Register the service worker inside try/catch and `.catch`, logging failures with `console.error`
    - _Requirements: 8.4, 12.1, 12.2, 12.3, 12.5, 13.1, 15.6_

  - [x] 10.7 Add `public/sw.js`, `public/manifest.webmanifest`, and manifest and icon links in `index.html`
    - Cache-first fetch handler that stores network responses on a cache miss, precache of the app shell, and deletion of old-version caches on activate
    - No requests to any backend, third-party API, or map tile server
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.7, 15.8_

  - [ ]* 10.8 Write component tests for Header and JikokuhyoGrid
    - Online/offline label swap on events, Up/Down toggle order, Legend symbols, レ, ∥, 指, and JR + ¥ cells, red ○ highlight and its removal
    - _Requirements: 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 12.3, 16.2, 16.3, 16.4_

  - [ ]* 10.9 Write component tests for PlannerDesk, KippuTicket, and App
    - Preset Demos fill inputs and show results, error messages, Saved Trip save/restore/delete with a mocked localStorage, Kippu contents and print call, disclaimer text
    - _Requirements: 11.3, 11.4, 11.6, 11.7, 13.2, 13.5, 14.1, 14.4, 14.8, 17.1, 17.2_

  - [ ]* 10.10 Write unit tests for `public/sw.js`
    - Mocked CacheStorage and fetch: cache-first hit, miss then network then cache add, activate deletes old caches
    - _Requirements: 15.2, 15.3, 15.4, 15.5_

- [x] 11. Documentation of the dataset disclaimer
  - [x] 11.1 Update `README.md`
    - Include the same disclaimer statement shown in the app (curated sample, not an official timetable or fare source)
    - _Requirements: 17.3_

- [x] 12. Final checkpoint - Run all verification gates
  - Run `npm run validate:timetables` (exit 0), `npm test` (all pass), and `npm run build` (zero errors). Ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests validate the fourteen universal properties in design.md; unit and component tests cover examples and edge cases
- Property test files are separate per property so they can run in parallel

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.3"] },
    { "id": 2, "tasks": ["2.2", "3.2"] },
    { "id": 3, "tasks": ["3.4", "3.5"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1"] },
    { "id": 6, "tasks": ["5.2", "6.1", "7.1", "8.1"] },
    { "id": 7, "tasks": ["5.3"] },
    { "id": 8, "tasks": ["5.4", "5.5", "5.6", "5.7", "5.8", "5.9", "5.10", "6.2", "6.3", "6.4", "7.2", "7.3", "7.4", "8.2", "8.3"] },
    { "id": 9, "tasks": ["9"] },
    { "id": 10, "tasks": ["10.1", "10.2", "10.3", "10.4", "10.7"] },
    { "id": 11, "tasks": ["10.5", "10.10"] },
    { "id": 12, "tasks": ["10.6"] },
    { "id": 13, "tasks": ["10.8", "10.9", "11.1"] },
    { "id": 14, "tasks": ["12"] }
  ]
}
```

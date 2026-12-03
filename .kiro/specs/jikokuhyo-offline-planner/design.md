# Design Document

## Overview

TrainJapan Planner is a static, client-only single-page application built with Vite, React 19, and TypeScript in strict mode. It has no server component: every capability described in requirements.md — timetable lookup, earliest-arrival routing, JR Pass surcharge evaluation, station-master note generation, the paper-style Jikokuhyo grid, the printable Kippu slip, saved trips, and offline operation — runs entirely in the browser against a bundled, curated JSON dataset.

The design separates the application into three layers:

1. **Data layer** (`src/data/*.json`) — curated, hand-authored lines, stations, services, transfer matrix, and JR Pass rules, checked by `scripts/validate-timetables.mjs`.
2. **Engine layer** (`src/engine/`) — pure TypeScript functions with no DOM or React dependency: time utilities, the router (earliest-arrival search with transfer-pace and JR Pass logic), the station-master note generator, and the saved-trip serializer/validator.
3. **Presentation layer** (`src/components/`, `App.tsx`, `main.tsx`) — React components that call the engine layer and render the Jikokuhyo grid, Planner Desk, Kippu slip, and header (including the Offline Indicator), plus the Service Worker registration and cache-first `public/sw.js`.

This separation lets the engine be covered by fast, deterministic Vitest unit and property-based tests with zero mocking, while the UI layer is covered by example-based/snapshot-style tests. It also matches the technology steering requirement that "all routing, transfer-buffer math, and JR Pass fare/surcharge rules" live in `src/engine/` as pure TypeScript.

## Architecture

```mermaid
flowchart TD
    subgraph DataLayer["Data Layer — src/data/*.json"]
        Stations[stations.json]
        Lines[lines.json]
        Services[services.json]
        Transfers[transfers.json]
        PassRules[jr-pass-rules.json]
    end

    subgraph EngineLayer["Engine Layer — src/engine/ (pure TS)"]
        TimeUtil[time.ts<br/>minute arithmetic]
        Router[router.ts<br/>earliest-arrival search]
        PassEngine[jrPass.ts<br/>coverage + surcharge]
        Notes[clerkNotes.ts<br/>station-master notes]
        SavedTrip[savedTrip.ts<br/>serialize / validate]
    end

    subgraph UILayer["Presentation Layer — src/components/, App.tsx"]
        PlannerDesk[PlannerDesk]
        Grid[JikokuhyoGrid]
        Kippu[KippuTicket]
        Header[Header + OfflineIndicator]
    end

    subgraph OfflineLayer["Offline Layer — public/"]
        SW[sw.js — cache-first]
        Manifest[manifest.webmanifest]
    end

    DataLayer -- "imported at build time" --> EngineLayer
    EngineLayer -- "pure function calls" --> UILayer
    UILayer -- "localStorage read/write" --> SavedTrip
    SW -- "caches bundled JS/CSS/JSON/fonts" --> UILayer
    UILayer -- "navigator.onLine" --> Header
```

### Key architectural decisions

| Decision | Rationale |
|---|---|
| Dataset imported as static JSON modules (not fetched at runtime) | Vite bundles JSON imports into the build; combined with the Service Worker caching the built assets, this guarantees the Dataset is available offline after first load, satisfying Requirement 15 without a separate fetch/cache step for data. |
| Engine has zero imports from `react` or `src/components/` | Enforces the "Pure Domain Logic" technology steering rule and makes the router directly testable with Vitest + a property-based testing library, with no DOM. |
| Time represented as integer minutes since 00:00 | Avoids `Date`/timezone drift (technology steering: "Deterministic Time Representation"); supports a same-day 06:00–22:30 service window (minutes 360–1350). |
| Router is a pure function `plan(input): PlanResult` | Same input always yields the same output (Requirement 6.7), and the function can be called repeatedly from React without memoization bugs. |
| JR Pass logic implemented as a decoration pass over a computed Itinerary, not as a separate search | Keeps the earliest-arrival search's objective (minimize arrival time) independent from pass bookkeeping (coverage/surcharge are reported for whichever route was found), while Requirement 8.4's covered-only alternative is obtained by re-running the same search with covered-Legs-only as a constraint. |
| Saved trips stored as validated JSON in `localStorage` | Requirement 14.5–14.8 require a round-trip-safe schema and graceful handling of corrupt/stale data; a dedicated `savedTrip.ts` module in the engine owns schema validation so both the UI and tests share one source of truth. |

## Components and Interfaces

### Data layer files

- `src/data/stations.json` — `Station[]`
- `src/data/lines.json` — `Line[]`
- `src/data/services.json` — `Service[]`
- `src/data/transfers.json` — `TransferMatrix`
- `src/data/jr-pass-rules.json` — `JrPassRules`

### Engine modules (`src/engine/`)

- **`time.ts`**
  - `type Minutes = number` — integer minutes since 00:00, domain `[0, 1440)`, service window `[360, 1350]` (06:00–22:30).
  - `applyTransferPace(baseMinutes: Minutes, pace: TransferPace): Minutes` — multiplies and rounds up (`Math.ceil`).
  - `formatHHMM(minutes: Minutes): string` — for display only; never used inside engine comparisons.

- **`router.ts`**
  - `type TransferPace = 0.8 | 1.0 | 1.5`
  - `interface PlanRequest { originStationId: string; destinationStationId: string; departureMinutes: Minutes; transferPace: TransferPace; jrPassEnabled: boolean }`
  - `type PlanResult = { kind: 'same-station' } | { kind: 'no-route' } | { kind: 'itinerary'; itinerary: Itinerary }`
  - `function plan(dataset: Dataset, request: PlanRequest): PlanResult` — main earliest-arrival search (Requirement 6).
  - `function planCoveredOnly(dataset: Dataset, request: PlanRequest): PlanResult` — same search restricted to JR-Pass-covered Services only (Requirement 8.4/8.6).
  - `function validateTransferPace(pace: unknown): pace is TransferPace`

- **`jrPass.ts`**
  - `function decorateWithPassInfo(dataset: Dataset, itinerary: Itinerary, jrPassEnabled: boolean): Itinerary` — sets `covered` and `surcharge` on each Leg and `totalSurcharge` on the Itinerary (Requirement 8.1–8.3, 8.5).

- **`clerkNotes.ts`**
  - `function generateNotes(dataset: Dataset, itinerary: Itinerary, jrPassEnabled: boolean): StationMasterNote[]` (Requirement 9).

- **`savedTrip.ts`**
  - `function serializeSavedTrip(trip: SavedTrip): string`
  - `function parseSavedTrips(raw: string | null, dataset: Dataset): { trips: SavedTrip[]; reset: boolean; skipped: string[] }` — returns `reset: true` when stored content is unparsable/invalid (Requirement 14.6), and lists any trip ids skipped for referencing unknown Stations (Requirement 14.7).

### React components (`src/components/`)

- **`Header.tsx`** — app title, `OfflineIndicator` (Requirement 16), dataset disclaimer link.
- **`PlannerDesk.tsx`** — origin/destination/time/pace/JR-Pass inputs, Preset Demo buttons (Requirement 11), itinerary summary, Station Master Notes, Save-Trip and Saved-Trips list (Requirement 14), "open Kippu" action (Requirement 13.1), error/validation messaging (Requirement 11.6–11.7).
- **`JikokuhyoGrid.tsx`** — renders Stations × Services grid for a selected Line/Direction (Requirement 10), Leg highlighting via red ○ markers driven by a `selectedLeg` prop (Requirement 12).
- **`KippuTicket.tsx`** — printable summary (Requirement 13), uses `@media print` rules to hide the rest of the page during printing (Requirement 13.6).
- **`App.tsx`** — top-level state: current `PlanResult`, `selectedLeg`, `selectedLine/Direction` for the grid, wires Planner Desk output to the grid per Requirement 12.1 and 12.5.

### Data flow for a plan request

1. `PlannerDesk` collects inputs and calls `router.plan(dataset, request)`.
2. If `kind === 'itinerary'`, `App` calls `jrPass.decorateWithPassInfo` then `clerkNotes.generateNotes`.
3. If `request.jrPassEnabled`, `App` also calls `router.planCoveredOnly` to offer the alternative covered-only itinerary (Requirement 8.4/8.6).
4. Results are passed down as props; no engine function is ever called from inside a React effect in a way that depends on previous render state, preserving the pure-function guarantee end to end.

## Data Models

All Dataset files are static JSON validated by `scripts/validate-timetables.mjs` against the shapes below (TypeScript types live alongside the engine in `src/engine/types.ts` and are the single source of truth for both the app and the validator).

```typescript
// src/engine/types.ts

interface Station {
  id: string;            // unique, e.g. "STA_TOKYO"
  nameEn: string;         // e.g. "Tokyo"
  nameJa: string;         // e.g. "東京"
}

type Direction = "Up" | "Down";

interface Line {
  id: string;             // unique, e.g. "LN_TOKAIDO_SHINKANSEN"
  nameEn: string;
  nameJa: string;
  stationIds: string[];   // ordered Down-direction order; Up is the reverse
}

interface StopTime {
  stationId: string;
  minutes: Minutes;       // integer minutes since 00:00, non-decreasing along the Service
  passThrough?: boolean;  // true => service passes without stopping (レ); omit the station's cell logic otherwise
}

type TrainType = "Nozomi" | "Hikari" | "Mizuho" | "Sakura" | /* ...other curated types */ string;

interface Service {
  id: string;             // unique, e.g. "SVC_NOZOMI_1"
  lineId: string;
  direction: Direction;
  trainType: TrainType;
  reservedSeatOnly: boolean; // drives the 指 column symbol
  stops: StopTime[];      // ordered consistent with Line.stationIds for `direction`
}

interface TransferMatrix {
  // same-line transfer default, in whole minutes, keyed by stationId
  sameLineDefaultMinutes: Record<string, number>;
  // cross-line transfer minimum, in whole minutes, keyed by stationId
  interLineMinutesByStation: Record<string, number>;
}

interface JrPassRule {
  trainType: TrainType;
  covered: boolean;
  surchargeJpy?: number;  // required and > 0 when covered === false
}

interface JrPassRules {
  rules: JrPassRule[];
}

interface Dataset {
  stations: Station[];
  lines: Line[];
  services: Service[];
  transfers: TransferMatrix;
  passRules: JrPassRules;
}

// Routing domain types

interface Leg {
  serviceId: string;
  lineId: string;
  trainType: TrainType;
  boardStationId: string;
  alightStationId: string;
  boardMinutes: Minutes;
  alightMinutes: Minutes;
  covered?: boolean;      // set only when JR Pass status is enabled
  surcharge?: number;     // JPY, set only when JR Pass status is enabled
}

interface Itinerary {
  legs: Leg[];            // empty when origin === destination
  totalSurcharge: number; // 0 when JR Pass is disabled
}

interface StationMasterNote {
  legIndex: number | "transfer";  // identifies which Leg or which transfer the note describes
  text: string;                   // includes Station nameEn + nameJa per Requirement 9.5
  tightConnection?: boolean;      // true when slack < 3 minutes above required transfer time
}

interface SavedTrip {
  id: string;
  originStationId: string;
  destinationStationId: string;
  departureMinutes: Minutes;
  transferPace: TransferPace;
  jrPassEnabled: boolean;
  savedAtMinutes: number; // epoch-ms timestamp of save, informational only
}
```

### Dataset size and reference constraints (Requirements 1–4)

- Exactly 8 `Line` records; 30–40 `Station` records; 90–110 `Service` records.
- Every `stationId` referenced by a `Line`, `Service.stops`, or `TransferMatrix` key must exist in `stations.json`.
- Every `Service.stops` sequence is ordered consistent with the `Line.stationIds` order for the Service's `direction` (reversed for `"Up"`), and `minutes` values are non-decreasing along that sequence.
- Each `Line` has at least one `Service` with `direction: "Down"` and at least one with `direction: "Up"`.
- `jr-pass-rules.json` includes a rule for every `trainType` present in `services.json`; `Nozomi` and `Mizuho` have `covered: false` with a `surchargeJpy > 0`; `Hikari` and `Sakura` have `covered: true`; at least one Service exists for each of these four train types.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below cover the pure engine logic in `src/engine/` (routing, transfer pace, JR Pass decoration, station-master notes, saved-trip serialization). UI rendering, interaction, Service Worker caching, and static copy requirements are intentionally excluded from property-based testing — see the Testing Strategy section for why, and for the example/integration/snapshot tests that cover them instead.

### Property 1: Earliest-arrival search returns a valid, optimal itinerary

For any Dataset, origin Station, destination Station (distinct from the origin), departure time, and Transfer_Pace, if `plan()` returns an itinerary, then every Leg boards at or after the requested departure time (for the first Leg) or at or after the previous Leg's alighting time plus the applicable paced minimum transfer time (for subsequent Legs), and the itinerary's arrival time is less than or equal to the arrival time of any itinerary found by an independent reference earliest-arrival search (e.g. Dijkstra/BFS over the same timetable graph) for the same inputs; and if the reference search finds no reachable itinerary, `plan()` returns a no-route result.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 2: Identical origin and destination yield an empty itinerary

For any Dataset, Station, departure time, and Transfer_Pace, calling `plan()` with identical origin and destination Stations returns an itinerary with zero Legs and zero total surcharge.

**Validates: Requirements 6.5**

### Property 3: Routing is deterministic

For any Dataset and any valid `PlanRequest`, calling `plan()` twice with the same request produces two structurally equal results.

**Validates: Requirements 6.7**

### Property 4: Transfer pace scaling matches the rounding formula

For any non-negative integer base transfer minutes and any Transfer_Pace in {0.8, 1.0, 1.5}, `applyTransferPace(base, pace)` equals `ceil(base * pace)`, is a whole number, and is greater than or equal to `base * pace`.

**Validates: Requirements 7.2**

### Property 5: Invalid transfer pace values are rejected

For any numeric value that is not 0.8, 1.0, or 1.5, `validateTransferPace` reports it as invalid, and `plan()` called with that value returns an error result that includes the invalid value.

**Validates: Requirements 7.3**

### Property 6: Transfer pace is monotonic in arrival time

For any Dataset, origin, destination, and departure time, the arrival time (or "no route", treated as greater than any arrival time) returned by `plan()` at Transfer_Pace 1.5 is greater than or equal to the result at Transfer_Pace 1.0, which is in turn greater than or equal to the result at Transfer_Pace 0.8.

**Validates: Requirements 7.4**

### Property 7: JR Pass coverage and surcharge decoration matches the rules table

For any Dataset, itinerary, and JR_Pass_Rules with JR Pass status enabled, after `decorateWithPassInfo` runs, every Leg's `covered` flag equals the `covered` flag of the JR_Pass_Rules entry for that Leg's train type, and every Leg whose `covered` flag is false has a `surcharge` equal to the `surchargeJpy` of that rules entry.

**Validates: Requirements 8.1, 8.2**

### Property 8: Total surcharge equals the sum of leg surcharges

For any itinerary decorated with JR Pass status enabled, the itinerary's `totalSurcharge` equals the sum of the `surcharge` values of its Legs.

**Validates: Requirements 8.3**

### Property 9: Covered-only alternative search is valid and complete

For any Dataset, origin, destination, departure time, and Transfer_Pace, if a reference earliest-arrival search restricted to JR-Pass-covered Services only finds a reachable itinerary, then `planCoveredOnly` returns an itinerary composed entirely of covered Legs; and if the restricted reference search finds no reachable itinerary, `planCoveredOnly` reports that no pass-covered alternative exists.

**Validates: Requirements 8.4, 8.6**

### Property 10: Disabling JR Pass zeroes surcharge and omits coverage marking

For any itinerary decorated with JR Pass status disabled, `totalSurcharge` is 0 and no Leg has a `covered` or `surcharge` field set.

**Validates: Requirements 8.5**

### Property 11: Station Master Notes mirror itinerary structure and transfer timing

For any itinerary with N Legs, `generateNotes` produces exactly N leg-notes and, when N is greater than 1, exactly N-1 transfer-notes; each transfer-note's stated available minutes equals the next Leg's boarding time minus the previous Leg's alighting time, and the note's `tightConnection` flag is true if and only if that slack is less than 3 minutes above the applicable paced minimum transfer time.

**Validates: Requirements 9.1, 9.2, 9.4**

### Property 12: Non-covered leg notes disclose train type and surcharge

For any itinerary Leg that is marked not covered while JR Pass status is enabled, the generated note text for that Leg contains both the Leg's train type and its surcharge amount.

**Validates: Requirements 9.3**

### Property 13: Notes name every mentioned Station bilingually

For any Station Master Note, for every Station it refers to (boarding, alighting, or transfer Station), the note text contains both that Station's English name and its Japanese name.

**Validates: Requirements 9.5**

### Property 14: Saved Trip serialization round-trips

For any valid `SavedTrip`, parsing the JSON string produced by `serializeSavedTrip` produces a `SavedTrip` deeply equal to the original.

**Validates: Requirements 14.5**

## Error Handling

| Condition | Engine behavior | UI behavior |
|---|---|---|
| Origin equals destination (Req 6.5, 11.7) | `plan()` returns `{ kind: 'same-station' }` | `PlannerDesk` shows "origin and destination must differ" and does not call the grid/notes/Kippu flow |
| No reachable itinerary on the service day (Req 6.4) | `plan()` returns `{ kind: 'no-route' }` | `PlannerDesk` shows "no route found for these inputs" |
| Invalid Transfer_Pace value (Req 7.3) | `plan()`/`validateTransferPace` returns an error identifying the offending value; this is a programming-contract error since the UI only ever offers the three allowed values, so it is primarily guarded by TypeScript's literal union type `TransferPace` and defensively re-checked at the engine boundary | `PlannerDesk` never constructs an out-of-range value (select input), so this path is unreachable from the UI and is covered purely by engine tests |
| No covered-only alternative exists while JR Pass is enabled (Req 8.6) | `planCoveredOnly()` returns `{ kind: 'no-route' }` | `PlannerDesk` shows "no pass-covered alternative exists" next to the primary itinerary, rather than blocking the primary result |
| Dataset validation failure (Req 5.2) | `scripts/validate-timetables.mjs` prints the file name, record id, and violation description, and exits non-zero; this blocks `npm run build` in CI and is also wired to a pre-save hook (`.kiro/hooks/timetable-integrity.json`) | N/A — build-time/CI concern, never reaches the running app |
| Saved Trips data is unparsable or fails schema validation (Req 14.6) | `parseSavedTrips` returns `{ trips: [], reset: true, skipped: [] }` | `PlannerDesk` shows an empty Saved Trips list with a message that saved data was reset |
| A Saved Trip references a Station not in the current Dataset (Req 14.7) | `parseSavedTrips` omits that trip and includes its id in `skipped` | `PlannerDesk` shows "this trip could not be restored" for each skipped trip, while still listing the remaining valid trips |
| `localStorage` is unavailable or a write throws (Req 14.8) | The save call site catches the exception; the engine's `serializeSavedTrip` itself never touches storage, keeping it a pure function | `PlannerDesk` shows "the trip could not be saved" and leaves the rest of the app usable |
| Service Worker registration fails (Req 15.6) | N/A | `main.tsx` wraps `navigator.serviceWorker.register(...)` in a try/catch (and checks `.catch` on the returned promise) and logs the failure with `console.error`; the app continues to render and function online |
| Cache miss while offline (Req 15.2–15.4) | N/A | `public/sw.js`'s `fetch` handler returns the cached response when present; on a miss it attempts the network and, if that also fails (offline), lets the browser report the standard network error for that one asset rather than crashing the app shell |

## Testing Strategy

### Dual approach

- **Unit tests** (Vitest) cover specific examples, edge cases, and error conditions for both the engine and the UI: Dataset shape fixtures, the three Preset Demos, the exact disclaimer text, the three documented symbols on representative grid cells, the save/restore/delete Saved Trip flow, and the online/offline label swap.
- **Property-based tests** (Vitest + `fast-check`) cover the fourteen universal properties above, each implemented as a single property test running a minimum of 100 iterations against randomly generated Datasets, requests, itineraries, or Saved Trips (using bounded generators that respect the Requirement 1–4 size/reference constraints so generated Datasets are always structurally valid).

### Why PBT does not cover every requirement

Requirements 10 (Jikokuhyo Grid rendering), 11 (Planner Desk UI/Preset Demos), 12 (Leg-to-grid highlighting), 13 (Kippu Slip rendering/print), most of 14 (Saved Trip CRUD/localStorage side effects, aside from the serialization round trip in Property 14), 15 (Service Worker caching), 16 (Offline Indicator), and 17 (disclaimer copy) are UI rendering, DOM interaction, browser-API side effects, or fixed copy. These do not expose a pure "for all inputs X, property P(X) holds" shape with a wide, generative input space; they are better covered by example-based component tests (React Testing Library) and, where relevant, a small number of integration tests against a mocked `localStorage` and a mocked Service Worker `CacheStorage`/`fetch` environment.

### Property test implementation notes

- Library: **fast-check** (TypeScript-native property-based testing library for Vitest).
- Each property test is tagged with a comment in the format:
  `// Feature: jikokuhyo-offline-planner, Property {number}: {property title}`
- Each test configures a minimum of 100 runs (`fc.assert(fc.property(...), { numRuns: 100 })` or higher where the input space is large, e.g. Property 1's full routing search).
- Generators for `Dataset`, `Service`, `TransferPace`, and `SavedTrip` live in `src/engine/__tests__/generators.ts` so Properties 1–14 share one consistent, bounded, schema-valid generation strategy (e.g. Station counts clamped to 30–40, Service counts clamped to 90–110, `Minutes` clamped to the 06:00–22:30 service window) and so the reference/brute-force oracles used in Properties 1 and 9 can be written once and reused.
- Property 1 and Property 9 use a **model-based testing** pattern: a simple, obviously-correct (if inefficient) reference search acts as the oracle that the production router's output is checked against, rather than asserting a specific numeric arrival time.

### Verification gates

Per the structure steering, before any milestone is considered complete:

1. `npm run validate:timetables` exits 0.
2. `npm test` (Vitest, unit + property tests) passes.
3. `npm run build` completes with zero TypeScript or Vite bundling errors.

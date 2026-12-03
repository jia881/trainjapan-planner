# Design: Resurrection Polish (Phase 2)

## Architecture Overview

Phase 2 extends the core Jikokuhyo engine with four UI/UX milestones, each adding a layer of interactivity without network coupling:

```
┌─────────────────────────────────────────────────────────────┐
│                    Planner_App (React)                      │
├─────────────────────────────────────────────────────────────┤
│  UI Layer (components)                                      │
│  ├─ TrainDiagram (M1: SVG diagram modal)                    │
│  ├─ JikokuhyoGrid with Click Handlers (M3)                  │
│  ├─ Kippu with Stamp (M2)                                   │
│  ├─ PaceSwitcher 3-button widget (M3)                       │
│  └─ Share button + hash display (M2)                        │
├─────────────────────────────────────────────────────────────┤
│  Engine Layer (pure TS, `src/engine/`)                      │
│  ├─ router.ts (plan, planCoveredOnly)                       │
│  ├─ shareHash.ts (encodePlanHash, decodePlanHash) [NEW]     │
│  ├─ clerkNotes.ts (generateNotes)                           │
│  ├─ jrPass.ts (decorateWithPassInfo)                        │
│  └─ __tests__/ (property tests, 100+ runs) [EXPANDED]       │
├─────────────────────────────────────────────────────────────┤
│  Data & Offline                                             │
│  ├─ src/data/*.json (curated dataset)                       │
│  └─ public/sw.js (cache-first Service Worker) [ENHANCED]    │
├─────────────────────────────────────────────────────────────┤
│  CI/Hooks                                                   │
│  └─ .kiro/hooks/engine-test-guard.json [NEW]                │
└─────────────────────────────────────────────────────────────┘
```

## M1: Train Diagram SVG

### Component Structure

```typescript
// src/components/TrainDiagram.tsx
interface TrainDiagramProps {
  service: Service;
  boardStationId: string;
  alightStationId: string;
  dataset: Dataset;
  onClose: () => void;
}

export function TrainDiagram({ service, boardStationId, alightStationId, dataset, onClose }: TrainDiagramProps) {
  // Build SVG coordinates from service stops
  // Highlight boarding and alighting stops
  // Render dwell times and pass-through indicators
}
```

### SVG Template Strategy

- **Vertical layout**: Each station at a fixed Y-offset; SVG coordinate math maps minute differences to pixel heights.
- **Stop rendering**: Circle for each stop, label (English + Japanese), dwell time, and symbols (レ for pass-through, ∥ for reserved).
- **Highlighting**: Boarding stop in green, alighting stop in red; traveled segment in bold line.
- **Legend**: Positioned at bottom explaining all symbols and colors.

### Coordinate Mapping

```
Y = 50 + (index * 60px)  // vertical spacing per station
Dwell = serviceMins[i] - serviceMins[i-1]  // minutes at stop
```

---

## M2: Tunnel Test + Kippu Stamp + URL Hash Sharing

### M2.1: Service Worker Enhancement

```javascript
// public/sw.js (cache-first strategy)
const CACHE_NAME = 'trainjapan-v1';
const urlsToCache = [
  '/',
  '/index.html',
  '/src/main.tsx',
  '/src/App.tsx',
  // ... all CSS, JS, and data assets
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(urlsToCache)));
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => response || fetch(event.request))
  );
});
```

**Offline guarantee**: All assets are served from cache; no network fallback is attempted if cache succeeds.

### M2.2: Kippu Stamp (SVG + Print CSS)

```typescript
// In Kippu component
export function KippuSlip({ itinerary, decorated, dataset }: KippuSlipProps) {
  const totalSurcharge = decorated.totalSurcharge;
  const stampText = totalSurcharge > 0 ? `¥${totalSurcharge}` : '通常';

  return (
    <div className="kippu-print" style={{ '@media print': { ... } }}>
      {/* Ticket content */}
      <svg className="stamp" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="45" fill="none" stroke="red" strokeWidth="2" />
        <text x="50" y="55" textAnchor="middle" fill="red" fontSize="16">{stampText}</text>
      </svg>
    </div>
  );
}
```

**Print CSS**:
```css
@media print {
  .kippu-print {
    width: 105mm;  /* A6 width */
    height: 148mm; /* A6 height */
    margin: 0;
    padding: 1rem;
  }
  .stamp {
    position: absolute;
    top: 1rem;
    right: 1rem;
    width: 3cm;
    height: 3cm;
  }
}
```

### M2.3: ShareHash Encoding/Decoding

```typescript
// src/engine/shareHash.ts

export function encodePlanHash(req: PlanRequest): string {
  // Format: #plan=ORIGIN_ID~DEST_ID~DEPMINS~PACE~JRFLAG
  // Example: #plan=STA_TOKYO~STA_KYOTO~480~1~1
  const paceNum = req.transferPace === 0.8 ? '0.8' : req.transferPace === 1.0 ? '1' : '1.5';
  const jrFlag = req.jrPassEnabled ? '1' : '0';
  return `#plan=${req.originStationId}~${req.destinationStationId}~${req.departureMinutes}~${paceNum}~${jrFlag}`;
}

export function decodePlanHash(hash: string, dataset: Dataset): PlanRequest | null {
  const match = hash.match(/^#plan=(.+)~(.+)~(\d+)~(0\.8|1|1\.5)~([01])$/);
  if (!match) return null;
  
  const [, originId, destId, depStr, paceStr, jrStr] = match;
  if (!dataset.stations.some(s => s.id === originId)) return null;
  if (!dataset.stations.some(s => s.id === destId)) return null;
  
  const depMins = parseInt(depStr, 10);
  if (depMins < 360 || depMins > 1350) return null;
  
  const pace: TransferPace = paceStr === '0.8' ? 0.8 : paceStr === '1' ? 1.0 : 1.5;
  const jrPass = jrStr === '1';
  
  return { originStationId: originId, destinationStationId: destId, departureMinutes: depMins, transferPace: pace, jrPassEnabled: jrPass };
}
```

**Hash Format Rationale**:
- Minimal: 5 fields separated by `~` (URL-safe, readable).
- Pace: `0.8`, `1`, `1.5` encoded as strings; decoded back to exact `TransferPace` enum.
- Validation: Origin and destination must exist; departure must be in [360, 1350].

---

## M3: Jikokuhyo Cell Click-to-Plan + 3-Button Pace Switcher

### Click Handler Integration

```typescript
// src/components/JikokuhyoGrid.tsx (enhanced)
export function JikokuhyoGrid({ dataset, onPlanUpdate }: JikokuhyoGridProps) {
  const handleCellClick = (service: Service, stationId: string) => {
    // Set origin to clicked station + service's first stop
    // Offer destination selector or default to next station
    // Update Planner_Desk with new request
    onPlanUpdate({ originStationId: stationId, ...someDefaults });
  };

  return (
    <table>
      {dataset.services.map((svc) => (
        svc.stops.map((stop) => (
          <td key={`${svc.id}-${stop.stationId}`} onClick={() => handleCellClick(svc, stop.stationId)}>
            {/* cell content */}
          </td>
        ))
      ))}
    </table>
  );
}
```

### Pace Switcher Component

```typescript
// src/components/PaceSwitcher.tsx
interface PaceSwitcherProps {
  current: TransferPace;
  onChange: (pace: TransferPace) => void;
}

export function PaceSwitcher({ current, onChange }: PaceSwitcherProps) {
  return (
    <div className="pace-buttons">
      {(['0.8', '1.0', '1.5'] as const).map((label) => (
        <button
          key={label}
          onClick={() => onChange(parseFloat(label) as TransferPace)}
          className={current === parseFloat(label) ? 'active' : ''}
        >
          {label}× ({label === '0.8' ? 'Fast' : label === '1.0' ? 'Normal' : 'Relaxed'})
        </button>
      ))}
    </div>
  );
}
```

**Styling**:
```css
.pace-buttons button.active {
  background: #4F46E5;
  color: white;
  border: 2px solid #4F46E5;
}
.pace-buttons button:not(.active) {
  background: #F3F4F6;
  color: #374151;
  border: 1px solid #D1D5DB;
}
```

---

## M4: Engine Test Guard Hook + Fast-Check Property Verification

### Hook Configuration

```json
// .kiro/hooks/engine-test-guard.json
{
  "version": "v1",
  "event": "PostFileSave",
  "pattern": "src/engine/.*\\.ts$",
  "commands": [
    {
      "run": "npm test",
      "mode": "sync",
      "onFailure": "warn"
    }
  ]
}
```

**Behavior**: When a TypeScript file under `src/engine/` is saved, the hook runs `npm test` synchronously and displays a warning if tests fail. This prevents silent regressions in the pure engine logic.

### Property Test Structure

```typescript
// src/engine/__tests__/properties.test.ts
describe("Engine property tests", () => {
  const RUNS = { numRuns: 100 };
  
  // Feature: jikokuhyo-offline-planner, Property 1: Earliest-arrival search returns a valid, optimal itinerary
  it("plan() matches the oracle's earliest arrival and reachability", () => {
    fc.assert(
      fc.property(datasetSpecArb, rawRequestArb, (spec, raw) => {
        const ds = buildDataset(spec);
        const req = requestFor(ds, raw);
        const result = plan(ds, req);
        const expected = oracleEarliestArrival(ds, req);
        
        if (expected === null) {
          expect(result.kind).toBe("no-route");
        } else {
          expect(result.kind).toBe("itinerary");
          expect(result.itinerary.legs[result.itinerary.legs.length - 1]!.alightMinutes).toBe(expected);
          expectValidLegs(ds, req, result.itinerary.legs);
        }
      }),
      RUNS
    );
  });
  
  // Additional properties cover pace monotonicity, surcharge totaling, and serialization
});
```

**Oracle Design**: The brute-force reference search (in `generators.ts`) uses a relaxation fixed-point algorithm:
1. Initialize with the origin station at departure time.
2. For each service, find all boardable state/stop combinations.
3. For each alight stop after boarding, record the new state.
4. Repeat until no new states are added (fixed point).
5. Return the earliest arrival at the destination, or null.

This oracle is **independent of the router** and serves as ground truth.

---

## Coordinate System: SVG Rendering

### Stop Placement

```
stopY(i) = headerHeight + (i * verticalSpacing)
           = 50px + (i * 60px)
```

### Dwell Time Display

```
dwell = serviceMins[i] - serviceMins[i-1]  // minutes
dwellText = `${dwell}m dwell`
```

### Line Drawing

```
startY = stopY(boardIdx)
endY = stopY(alightIdx)
line from (100, startY) to (100, endY)
```

---

## Verification Plan

| Task | Verification | Evidence |
|------|--------------|----------|
| M1 SVG render | Manual inspection + unit test on mock Service | Screenshot + test output |
| M2 Tunnel test | DevTools offline, no network tab entries | Video recording offline planner flow |
| M2 Kippu stamp | Manual print to A6 paper | Printed ticket with visible red stamp |
| M2 Hash encode/decode | Property test round-trip + unit test malformed input | Test output with 100 runs |
| M3 Click-to-plan | Manual click on grid cell, Planner updates | Screen recording showing selection |
| M3 Pace buttons | Click each button, check re-plan and URL hash update | Pace-based itinerary change screenshot |
| M4 Hook | Save `src/engine/router.ts`, confirm test runs | Hook output in Kiro CLI log |
| M4 Properties | All property tests run with numRuns: 100 | Test summary with pass count |

---

## File Additions & Modifications

### New Files

- `src/components/TrainDiagram.tsx` (M1)
- `src/engine/shareHash.ts` (M2)
- `src/components/PaceSwitcher.tsx` (M3)
- `.kiro/hooks/engine-test-guard.json` (M4)

### Modified Files

- `src/components/JikokuhyoGrid.tsx` (add click handler, M3)
- `public/sw.js` (enhance cache strategy, M2)
- `src/engine/__tests__/properties.test.ts` (expand property suite, M4)
- `src/App.tsx` (wire hash routing, pace updates, M2–M3)
- `README.md` (document tunnel test, sharing, properties)

### Verification Scripts

- `.github/workflows/deploy.yml` (already exists; CI runs tests before build)

---

## Performance & Offline Guarantees

1. **SVG render**: < 100ms for a 10-stop service (no DOM reflows).
2. **Cache coverage**: All `.js`, `.css`, `.wasm`, `/data/`, and `/public/` assets cached on first load.
3. **Share hash decode**: < 10ms regex + array lookup.
4. **Pace switch re-plan**: < 50ms with dataset of ~100 services.
5. **Property test**: 100 runs of multi-leg oracle + router ≈ 2–5 seconds locally.


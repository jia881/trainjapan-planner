# Repository Structure & Quality Gates

## Directory Layout
```text
.
├── .github/workflows/deploy.yml   # GitHub Pages static build & deploy
├── .kiro/
│   ├── hooks/                     # Agent hooks (timetable-integrity.json)
│   ├── specs/jikokuhyo-offline-planner/
│   │   ├── requirements.md        # EARS requirements
│   │   ├── design.md              # Architecture, schemas, algorithms
│   │   └── tasks.md               # Sequential implementation tasks
│   └── steering/                  # product.md, tech.md, structure.md
├── public/
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Cache-first offline Service Worker
├── scripts/
│   └── validate-timetables.mjs    # Schema & monotonicity validator
├── src/
│   ├── data/                      # Curated stations, lines, services, passes JSON
│   ├── engine/                    # Pure TS router, pass rules, clerk notes, tests
│   ├── components/                # JikokuhyoGrid, PlannerDesk, KippuTicket, Header
│   ├── App.tsx
│   └── main.tsx
├── LICENSE                        # MIT License
└── README.md
```

## Verification Gates
Before considering any milestone complete, run:
1. `npm run validate:timetables` — exits `0`
2. `npm test` — all Vitest unit tests pass
3. `npm run build` — zero TypeScript or Vite bundling errors

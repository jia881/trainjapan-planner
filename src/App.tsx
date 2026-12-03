import { useRef, useState } from 'react';
import Header from './components/Header';
import JikokuhyoGrid from './components/JikokuhyoGrid';
import KippuTicket from './components/KippuTicket';
import PlannerDesk, { type RouteView } from './components/PlannerDesk';
import { DATASET, PRESET_DEMOS } from './data/dataset';
import { buildPlanOutcome, type PlanOutcome } from './engine/planOutcome';
import type { Direction, Itinerary, Leg, PlanRequest } from './engine/types';

type MobileTab = 'desk' | 'sheet';

/** Preset Demo 2 (Tokyo → Hakata, Nozomi surcharge vs covered alternative) loads on first paint. */
const INITIAL_DEMO = PRESET_DEMOS[1] ?? PRESET_DEMOS[0]!;
const INITIAL_REQUEST: PlanRequest = {
  originStationId: INITIAL_DEMO.originStationId,
  destinationStationId: INITIAL_DEMO.destinationStationId,
  departureMinutes: INITIAL_DEMO.departureMinutes,
  transferPace: INITIAL_DEMO.transferPace,
  jrPassEnabled: INITIAL_DEMO.jrPassEnabled,
};

function activeItinerary(outcome: PlanOutcome, view: RouteView): Itinerary | null {
  const alt = outcome.alternative;
  const shown = view === 'covered' && alt?.kind === 'itinerary' ? alt : outcome.primary;
  return shown.kind === 'itinerary' ? shown.itinerary : null;
}

/** Line and direction of the Service a Leg rides (Requirement 12.1). */
function gridFocusFor(leg: Leg): { lineId: string; direction: Direction } | null {
  const service = DATASET.services.find((s) => s.id === leg.serviceId);
  return service ? { lineId: service.lineId, direction: service.direction } : null;
}

const INITIAL_OUTCOME = buildPlanOutcome(DATASET, INITIAL_REQUEST);
const INITIAL_FIRST_LEG = activeItinerary(INITIAL_OUTCOME, 'primary')?.legs[0];
const INITIAL_GRID: { lineId: string; direction: Direction } = (INITIAL_FIRST_LEG &&
  gridFocusFor(INITIAL_FIRST_LEG)) || { lineId: DATASET.lines[0]?.id ?? '', direction: 'Down' };

export default function App() {
  const [outcome, setOutcome] = useState<PlanOutcome>(INITIAL_OUTCOME);
  const [view, setView] = useState<RouteView>('primary');
  const [selectedLegIndex, setSelectedLegIndex] = useState<number | null>(INITIAL_FIRST_LEG ? 0 : null);
  const [grid, setGrid] = useState<{ lineId: string; direction: Direction }>(INITIAL_GRID);
  const [mobileTab, setMobileTab] = useState<MobileTab>('desk');
  const kippuRef = useRef<HTMLElement>(null);

  const itinerary = activeItinerary(outcome, view);
  const selectedLeg = itinerary && selectedLegIndex !== null ? (itinerary.legs[selectedLegIndex] ?? null) : null;

  function handlePlan(request: PlanRequest) {
    // New inputs clear the previous selection (Requirement 12.5).
    setOutcome(buildPlanOutcome(DATASET, request));
    setView('primary');
    setSelectedLegIndex(null);
  }

  function handleViewChange(next: RouteView) {
    setView(next);
    setSelectedLegIndex(null);
  }

  function handleSelectLeg(index: number) {
    const leg = itinerary?.legs[index];
    if (!leg) return;
    setSelectedLegIndex(index);
    const focus = gridFocusFor(leg);
    if (focus) setGrid(focus);
    setMobileTab('sheet');
  }

  function handleOpenKippu() {
    setMobileTab('desk');
    const el = kippuRef.current;
    if (!el) return;
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    el.focus({ preventScroll: true });
  }

  const tabClass = (active: boolean) =>
    `flex-1 border-b-4 px-3 py-2 text-sm font-black ${
      active ? 'border-stamp bg-[#fbf7ea]' : 'border-transparent bg-paper-deep text-[#5b5040]'
    }`;

  return (
    <div className="min-h-screen">
      <Header />

      <div role="tablist" aria-label="Panels" className="no-print flex border-b border-rule lg:hidden">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'desk'}
          className={tabClass(mobileTab === 'desk')}
          onClick={() => setMobileTab('desk')}
        >
          Planner Desk <span lang="ja">窓口</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'sheet'}
          className={tabClass(mobileTab === 'sheet')}
          onClick={() => setMobileTab('sheet')}
        >
          Jikokuhyo <span lang="ja">時刻表</span>
          {selectedLeg && (
            <span aria-label="Leg marked" className="ml-1 text-stamp">
              ○
            </span>
          )}
        </button>
      </div>

      <main className="mx-auto grid max-w-[1500px] gap-4 p-3 lg:grid-cols-[minmax(22rem,28rem)_minmax(0,1fr)]">
        <div className={`${mobileTab === 'desk' ? 'block' : 'hidden'} min-w-0 space-y-4 lg:block`}>
          <PlannerDesk
            dataset={DATASET}
            initialRequest={INITIAL_REQUEST}
            outcome={outcome}
            activeView={view}
            onViewChange={handleViewChange}
            selectedLegIndex={selectedLegIndex}
            onSelectLeg={handleSelectLeg}
            onPlan={handlePlan}
            onOpenKippu={handleOpenKippu}
          />
          {itinerary && (
            <KippuTicket
              ref={kippuRef}
              dataset={DATASET}
              itinerary={itinerary}
              jrPassEnabled={outcome.request.jrPassEnabled}
              routeLabel={view === 'covered' ? 'JR Pass covered-only route' : 'Fastest route'}
            />
          )}
        </div>

        <div
          className={`${
            mobileTab === 'sheet' ? 'block' : 'hidden'
          } min-w-0 h-[78vh] lg:h-auto lg:sticky lg:top-3 lg:block lg:self-start lg:max-h-[calc(100vh-7.5rem)] [&>section]:h-full lg:[&>section]:h-auto lg:[&>section]:max-h-full`}
        >
          <JikokuhyoGrid
            dataset={DATASET}
            lineId={grid.lineId}
            direction={grid.direction}
            onLineChange={(lineId) => setGrid((g) => ({ ...g, lineId }))}
            onDirectionChange={(direction) => setGrid((g) => ({ ...g, direction }))}
            selectedLeg={selectedLeg}
            jrPassEnabled={outcome.request.jrPassEnabled}
          />
        </div>
      </main>
    </div>
  );
}

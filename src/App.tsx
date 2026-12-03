import { useEffect, useRef, useState } from 'react';
import Header from './components/Header';
import JikokuhyoGrid from './components/JikokuhyoGrid';
import KippuTicket from './components/KippuTicket';
import PlannerDesk, { type RouteView } from './components/PlannerDesk';
import TrainDiagram from './components/TrainDiagram';
import { DATASET, PRESET_DEMOS } from './data/dataset';
import { buildPlanOutcome, type PlanOutcome } from './engine/planOutcome';
import { decodePlanHash } from './engine/shareHash';
import { SERVICE_END_MINUTES, SERVICE_START_MINUTES } from './engine/time';
import type { Direction, Itinerary, Leg, PlanRequest } from './engine/types';

type MobileTab = 'desk' | 'sheet';
type SheetView = 'jikokuhyo' | 'diagram';

/** Preset Demo 2 (Tokyo → Hakata, Nozomi surcharge vs covered alternative) is the fallback first paint. */
const DEMO_REQUEST: PlanRequest = (() => {
  const demo = PRESET_DEMOS[1] ?? PRESET_DEMOS[0]!;
  return {
    originStationId: demo.originStationId,
    destinationStationId: demo.destinationStationId,
    departureMinutes: demo.departureMinutes,
    transferPace: demo.transferPace,
    jrPassEnabled: demo.jrPassEnabled,
  };
})();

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

/** Valid `#plan=` hash from the address bar, else Demo 2. Evaluated once on first render. */
function readInitialState() {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  const request = decodePlanHash(hash, DATASET) ?? DEMO_REQUEST;
  const outcome = buildPlanOutcome(DATASET, request);
  const firstLeg = activeItinerary(outcome, 'primary')?.legs[0];
  const grid: { lineId: string; direction: Direction } = (firstLeg && gridFocusFor(firstLeg)) || {
    lineId: DATASET.lines[0]?.id ?? '',
    direction: 'Down',
  };
  return { request, outcome, firstLeg, grid };
}
export default function App() {
  const [initial] = useState(readInitialState);
  const [outcome, setOutcome] = useState<PlanOutcome>(initial.outcome);
  const [view, setView] = useState<RouteView>('primary');
  const [selectedLegIndex, setSelectedLegIndex] = useState<number | null>(initial.firstLeg ? 0 : null);
  const [grid, setGrid] = useState<{ lineId: string; direction: Direction }>(initial.grid);
  const [mobileTab, setMobileTab] = useState<MobileTab>('desk');
  const [sheetView, setSheetView] = useState<SheetView>('jikokuhyo');
  const kippuRef = useRef<HTMLElement>(null);

  const itinerary = activeItinerary(outcome, view);
  const selectedLeg = itinerary && selectedLegIndex !== null ? (itinerary.legs[selectedLegIndex] ?? null) : null;

  function handlePlan(request: PlanRequest) {
    // New inputs clear the previous selection (Requirement 12.5).
    setOutcome(buildPlanOutcome(DATASET, request));
    setView('primary');
    setSelectedLegIndex(null);
  }

  // Opening a shared link in an already-open tab only changes the hash.
  useEffect(() => {
    function onHashChange() {
      const request = decodePlanHash(window.location.hash, DATASET);
      if (!request) return;
      const next = buildPlanOutcome(DATASET, request);
      const first = activeItinerary(next, 'primary')?.legs[0];
      setOutcome(next);
      setView('primary');
      setSelectedLegIndex(first ? 0 : null);
      const focus = first && gridFocusFor(first);
      if (focus) setGrid(focus);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  /** "Plan from here": the clicked stop becomes the origin and the desk re-plans immediately. */
  function handlePickDeparture(stationId: string, minutes: number) {
    const current = outcome.request;
    let destinationStationId = current.destinationStationId;
    if (destinationStationId === stationId) {
      destinationStationId = stationId === 'STA_TOKYO' ? 'STA_HAKATA' : 'STA_TOKYO';
    }
    handlePlan({
      ...current,
      originStationId: stationId,
      destinationStationId,
      departureMinutes: Math.min(SERVICE_END_MINUTES, Math.max(SERVICE_START_MINUTES, minutes)),
    });
    setMobileTab('desk');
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
            initialRequest={initial.request}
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
              request={outcome.request}
            />
          )}
        </div>

        <div
          className={`${
            mobileTab === 'sheet' ? 'flex' : 'hidden'
          } min-w-0 h-[78vh] flex-col gap-2 lg:flex lg:h-auto lg:sticky lg:top-3 lg:self-start lg:max-h-[calc(100vh-7.5rem)] [&>section]:min-h-0 [&>section]:flex-1 lg:[&>section]:flex-initial`}
        >
          <div
            role="group"
            aria-label="Sheet view"
            className="no-print inline-flex shrink-0 self-start overflow-hidden rounded-[2px] border border-ink"
          >
            <button
              type="button"
              aria-pressed={sheetView === 'jikokuhyo'}
              onClick={() => setSheetView('jikokuhyo')}
              className={`px-3 py-1 text-sm font-bold ${
                sheetView === 'jikokuhyo' ? 'bg-shinkansen text-white' : 'bg-[#fffdf5] text-ink hover:bg-white'
              }`}
            >
              Jikokuhyo <span lang="ja">時刻表</span>
            </button>
            <button
              type="button"
              aria-pressed={sheetView === 'diagram'}
              onClick={() => setSheetView('diagram')}
              className={`border-l border-ink px-3 py-1 text-sm font-bold ${
                sheetView === 'diagram' ? 'bg-shinkansen text-white' : 'bg-[#fffdf5] text-ink hover:bg-white'
              }`}
            >
              Train Diagram <span lang="ja">列車ダイヤ</span>
            </button>
          </div>
          {sheetView === 'jikokuhyo' ? (
            <JikokuhyoGrid
              dataset={DATASET}
              lineId={grid.lineId}
              direction={grid.direction}
              onLineChange={(lineId) => setGrid((g) => ({ ...g, lineId }))}
              onDirectionChange={(direction) => setGrid((g) => ({ ...g, direction }))}
              selectedLeg={selectedLeg}
              jrPassEnabled={outcome.request.jrPassEnabled}
              onPickDeparture={handlePickDeparture}
            />
          ) : (
            <TrainDiagram
              dataset={DATASET}
              lineId={grid.lineId}
              direction={grid.direction}
              onLineChange={(lineId) => setGrid((g) => ({ ...g, lineId }))}
              onDirectionChange={(direction) => setGrid((g) => ({ ...g, direction }))}
              selectedLeg={selectedLeg}
              jrPassEnabled={outcome.request.jrPassEnabled}
              onPickDeparture={handlePickDeparture}
            />
          )}
        </div>
      </main>
    </div>
  );
}

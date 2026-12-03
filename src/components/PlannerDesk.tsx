import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookmarkPlus,
  FileText,
  History,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Dataset,
  Itinerary,
  Minutes,
  PlanRequest,
  SavedTrip,
  StationMasterNote,
  TransferPace,
} from '../engine/types';
import type { PlanOutcome } from '../engine/planOutcome';
import { PRESET_DEMOS } from '../data/dataset';
import { SERVICE_END_MINUTES, SERVICE_START_MINUTES, formatHHMM } from '../engine/time';
import { parseSavedTrips, serializeSavedTrips } from '../engine/savedTrip';
import { DISCLAIMER_TEXT } from './Header';

export const SAVED_TRIPS_KEY = 'trainjapan_saved_trips_v1';

export type RouteView = 'primary' | 'covered';

const PACES: { value: TransferPace; name: string; ja: string }[] = [
  { value: 0.8, name: 'Brisk', ja: '急ぎ' },
  { value: 1.0, name: 'Standard', ja: '標準' },
  { value: 1.5, name: 'Relaxed', ja: 'ゆとり' },
];

interface PlannerDeskProps {
  dataset: Dataset;
  /** Values used to fill the form on first render. */
  initialRequest: PlanRequest;
  outcome: PlanOutcome;
  activeView: RouteView;
  onViewChange: (view: RouteView) => void;
  selectedLegIndex: number | null;
  onSelectLeg: (index: number) => void;
  onPlan: (request: PlanRequest) => void;
  onOpenKippu: () => void;
}

interface Notice {
  id: number;
  tone: 'warn' | 'error';
  text: string;
}

function parseHHMM(text: string): Minutes | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

function clampDeparture(minutes: Minutes): Minutes {
  return Math.min(SERVICE_END_MINUTES, Math.max(SERVICE_START_MINUTES, minutes));
}

function formatYen(amount: number): string {
  return `¥${amount.toLocaleString('en-US')}`;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

let noticeCounter = 0;
function makeNotice(tone: Notice['tone'], text: string): Notice {
  noticeCounter += 1;
  return { id: noticeCounter, tone, text };
}

interface LoadedTrips {
  trips: SavedTrip[];
  notices: Notice[];
  needsReset: boolean;
}

/** Reads the Saved Trips Pocket. Never throws; unavailable storage yields an empty list. */
function loadSavedTrips(dataset: Dataset): LoadedTrips {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SAVED_TRIPS_KEY);
  } catch {
    return {
      trips: [],
      notices: [makeNotice('warn', 'Local storage is unavailable, so saved trips cannot be loaded.')],
      needsReset: false,
    };
  }
  const parsed = parseSavedTrips(raw, dataset);
  const notices: Notice[] = [];
  if (parsed.reset) {
    notices.push(makeNotice('warn', 'Saved trip data was unreadable and has been reset.'));
  }
  for (const id of parsed.skipped) {
    notices.push(
      makeNotice('warn', `This trip could not be restored (unknown station in trip ${id}).`)
    );
  }
  return { trips: parsed.trips, notices, needsReset: parsed.reset };
}

function Badge({
  tone,
  children,
}: {
  tone: 'midori' | 'blue' | 'stamp' | 'amber';
  children: ReactNode;
}) {
  const cls = {
    midori: 'bg-midori text-white',
    blue: 'bg-shinkansen text-white',
    stamp: 'bg-stamp text-white',
    amber: 'bg-amber-200 text-stamp border border-stamp',
  }[tone];
  return (
    <span className={`tabular inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[0.7rem] font-black leading-none ${cls}`}>
      {children}
    </span>
  );
}

export default function PlannerDesk({
  dataset,
  initialRequest,
  outcome,
  activeView,
  onViewChange,
  selectedLegIndex,
  onSelectLeg,
  onPlan,
  onOpenKippu,
}: PlannerDeskProps) {
  const [origin, setOrigin] = useState(initialRequest.originStationId);
  const [destination, setDestination] = useState(initialRequest.destinationStationId);
  const [timeText, setTimeText] = useState(formatHHMM(initialRequest.departureMinutes));
  const [pace, setPace] = useState<TransferPace>(initialRequest.transferPace);
  const [jrPass, setJrPass] = useState(initialRequest.jrPassEnabled);

  // Mirror the request into the form whenever it changes from outside this form
  // (preset, saved trip, "Plan from here", shared URL hash). Plain typing leaves
  // outcome.request untouched, so manual edits are never overwritten.
  const [syncedRequest, setSyncedRequest] = useState(outcome.request);
  if (syncedRequest !== outcome.request) {
    const r = outcome.request;
    setSyncedRequest(r);
    setOrigin(r.originStationId);
    setDestination(r.destinationStationId);
    setTimeText(formatHHMM(r.departureMinutes));
    setPace(r.transferPace);
    setJrPass(r.jrPassEnabled);
  }

  const activePresetId =
    PRESET_DEMOS.find(
      (p) =>
        p.originStationId === outcome.request.originStationId &&
        p.destinationStationId === outcome.request.destinationStationId &&
        p.departureMinutes === outcome.request.departureMinutes &&
        p.transferPace === outcome.request.transferPace &&
        p.jrPassEnabled === outcome.request.jrPassEnabled
    )?.id ?? null;
  const [loaded] = useState(() => loadSavedTrips(dataset));
  const [trips, setTrips] = useState<SavedTrip[]>(loaded.trips);
  const [notices, setNotices] = useState<Notice[]>(loaded.notices);

  // Discard unreadable stored content once, outside the state initializer.
  useEffect(() => {
    if (!loaded.needsReset) return;
    try {
      window.localStorage.removeItem(SAVED_TRIPS_KEY);
    } catch {
      /* storage unavailable: nothing to discard */
    }
  }, [loaded.needsReset]);

  const stationName = (id: string) => {
    const s = dataset.stations.find((st) => st.id === id);
    return s ? `${s.nameEn} ${s.nameJa}` : id;
  };
  const stationNode = (id: string) => {
    const s = dataset.stations.find((st) => st.id === id);
    return (
      <>
        {s?.nameEn ?? id}{' '}
        <span lang="ja">{s?.nameJa}</span>
      </>
    );
  };

  function commitTime(): Minutes {
    const parsed = parseHHMM(timeText);
    const minutes = clampDeparture(parsed ?? SERVICE_START_MINUTES);
    setTimeText(formatHHMM(minutes));
    return minutes;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onPlan({
      originStationId: origin,
      destinationStationId: destination,
      departureMinutes: commitTime(),
      transferPace: pace,
      jrPassEnabled: jrPass,
    });
  }

  function applyRequest(request: PlanRequest) {
    // The form follows outcome.request, so planning is enough to fill the inputs.
    onPlan(request);
  }

  /** Pace buttons re-route immediately with the other form values as they stand. */
  function handlePaceClick(next: TransferPace) {
    setPace(next);
    onPlan({
      originStationId: origin,
      destinationStationId: destination,
      departureMinutes: commitTime(),
      transferPace: next,
      jrPassEnabled: jrPass,
    });
  }

  function writeTrips(next: SavedTrip[]): boolean {
    try {
      window.localStorage.setItem(SAVED_TRIPS_KEY, serializeSavedTrips(next));
      return true;
    } catch {
      setNotices((prev) => [
        ...prev,
        makeNotice('error', 'The trip could not be saved. Local storage is unavailable or full.'),
      ]);
      return false;
    }
  }

  function saveTrip() {
    const r = outcome.request;
    const now = Date.now();
    const trip: SavedTrip = {
      id: `trip-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      originStationId: r.originStationId,
      destinationStationId: r.destinationStationId,
      departureMinutes: r.departureMinutes,
      transferPace: r.transferPace,
      jrPassEnabled: r.jrPassEnabled,
      savedAtMinutes: now,
    };
    const next = [...trips, trip];
    if (writeTrips(next)) setTrips(next);
  }

  function deleteTrip(id: string) {
    const next = trips.filter((t) => t.id !== id);
    if (writeTrips(next)) setTrips(next);
  }

  const alternative = outcome.alternative;
  const primary = outcome.primary;
  const viewed =
    activeView === 'covered' && alternative?.kind === 'itinerary' ? alternative : primary;
  const requestJrPass = outcome.request.jrPassEnabled;

  function renderLegs(itinerary: Itinerary, notes: StationMasterNote[]) {
    const first = itinerary.legs[0];
    const last = itinerary.legs[itinerary.legs.length - 1];
    const legNotes = notes.filter((n) => typeof n.legIndex === 'number');
    const transferNotes = notes.filter((n) => n.legIndex === 'transfer');
    return (
      <>
        {first && last && (
          <p className="tabular mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span>
              <span className="text-[#5b5040]">Depart </span>
              <b>{formatHHMM(first.boardMinutes)}</b>
            </span>
            <span>
              <span className="text-[#5b5040]">Arrive </span>
              <b>{formatHHMM(last.alightMinutes)}</b>
            </span>
            <span>
              <span className="text-[#5b5040]">Time </span>
              <b>{formatDuration(last.alightMinutes - first.boardMinutes)}</b>
            </span>
            <span>
              <span className="text-[#5b5040]">Transfers </span>
              <b>{itinerary.legs.length - 1}</b>
            </span>
            {requestJrPass && (
              <span>
                <span className="text-[#5b5040]">Total surcharge </span>
                <b className={itinerary.totalSurcharge > 0 ? 'text-stamp' : 'text-midori'}>
                  {formatYen(itinerary.totalSurcharge)}
                </b>
              </span>
            )}
          </p>
        )}

        <p className="mb-1 text-xs italic text-[#5b5040]">Click any leg to mark on Jikokuhyo</p>
        <ol aria-label="Itinerary legs" className="space-y-1.5">
          {itinerary.legs.map((leg, i) => {
            const selected = selectedLegIndex === i;
            return (
              <li key={`${leg.serviceId}-${i}`}>
                <button
                  type="button"
                  aria-pressed={selected}
                  data-leg-index={i}
                  onClick={() => onSelectLeg(i)}
                  className={`block w-full border-l-[6px] px-2.5 py-1.5 text-left text-sm transition-colors ${
                    selected
                      ? 'border-stamp bg-[#fbe4e0] shadow-[0_0_0_2px_var(--stamp)_inset]'
                      : 'border-shinkansen bg-[#fffdf5] shadow-[0_0_0_1px_var(--rule)_inset] hover:bg-white'
                  }`}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="tabular text-xs font-bold text-[#5b5040]">LEG {i + 1}</span>
                    <span className="font-black text-shinkansen">{leg.trainType}</span>
                    <span className="tabular text-[0.7rem] text-[#5b5040]">{leg.serviceId}</span>
                    {requestJrPass && leg.covered === true && <Badge tone="midori">JR</Badge>}
                    {requestJrPass && leg.covered === false && (
                      <Badge tone="blue">+{formatYen(leg.surcharge ?? 0)}</Badge>
                    )}
                    {selected && (
                      <span className="ml-auto text-xs font-black text-stamp">
                        <span aria-hidden="true">○ </span>ON JIKOKUHYO
                      </span>
                    )}
                  </span>
                  <span className="tabular mt-0.5 block">
                    <b>{formatHHMM(leg.boardMinutes)}</b> {stationNode(leg.boardStationId)}
                    <span aria-hidden="true" className="mx-1 text-shinkansen">
                      →
                    </span>
                    <b>{formatHHMM(leg.alightMinutes)}</b> {stationNode(leg.alightStationId)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <h3 className="mt-3 text-sm font-black">
          Station-Master Clerk Notes <span lang="ja">駅長メモ</span>
        </h3>
        <ul aria-label="Station-Master Clerk Notes" className="mt-1 space-y-1">
          {legNotes.map((note, i) => {
            const transfer = transferNotes[i];
            return (
              <li key={`leg-${note.legIndex}`} className="space-y-1">
                <p className="rounded-[2px] bg-[#f1e9d2] px-2 py-1 text-xs leading-snug">{note.text}</p>
                {transfer && (
                  <p
                    data-tight={transfer.tightConnection ? 'true' : undefined}
                    className={`flex items-start gap-1.5 rounded-[2px] px-2 py-1 text-xs leading-snug ${
                      transfer.tightConnection
                        ? 'border border-stamp bg-amber-100 text-stamp'
                        : 'bg-[#e4f1e8]'
                    }`}
                  >
                    {transfer.tightConnection && (
                      <span className="inline-flex shrink-0 items-center gap-1 font-black">
                        <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                        TIGHT
                      </span>
                    )}
                    <span>{transfer.text}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <section aria-label="Midori-no-Madoguchi planner desk" className="paper-card">
      <div className="flex items-center gap-2 border-b-4 border-midori bg-paper-deep px-3 py-2">
        <span
          lang="ja"
          aria-hidden="true"
          className="rounded-[2px] bg-midori px-1.5 py-0.5 text-sm font-black text-white"
        >
          みどりの窓口
        </span>
        <h2 className="text-lg font-black">Planner Desk</h2>
      </div>

      <div className="space-y-3 p-3">
        <div>
          <p className="field-label">Preset Demos</p>
          <div className="grid gap-1.5">
            {PRESET_DEMOS.map((demo, i) => (
              <button
                key={demo.id}
                type="button"
                title={demo.description}
                aria-pressed={activePresetId === demo.id}
                onClick={() =>
                  applyRequest({
                    originStationId: demo.originStationId,
                    destinationStationId: demo.destinationStationId,
                    departureMinutes: demo.departureMinutes,
                    transferPace: demo.transferPace,
                    jrPassEnabled: demo.jrPassEnabled,
                  })
                }
                className={`flex items-baseline gap-2 border px-2 py-1.5 text-left text-sm ${
                  activePresetId === demo.id
                    ? 'border-midori bg-[#d9ecdf] font-bold'
                    : 'border-rule bg-[#fffdf5] hover:bg-white'
                }`}
              >
                <span className="tabular shrink-0 whitespace-nowrap text-xs font-black text-midori">DEMO {i + 1}</span>
                <span className="leading-tight">{demo.name}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5" aria-label="Trip inputs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
            <label className="block min-w-0">
              <span className="field-label">Origin 出発駅</span>
              <select
                className="field-control w-full min-w-0 max-w-full truncate"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
              >
                {dataset.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameEn} {s.nameJa}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="desk-button justify-self-start px-2 sm:justify-self-auto"
              aria-label="Swap origin and destination"
              title="Swap"
              onClick={() => {
                setOrigin(destination);
                setDestination(origin);
              }}
            >
              <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
            </button>
            <label className="block min-w-0">
              <span className="field-label">Destination 到着駅</span>
              <select
                className="field-control w-full min-w-0 max-w-full truncate"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                {dataset.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameEn} {s.nameJa}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {origin === destination && (
            <p className="text-xs font-bold text-stamp">Pick two different stations to plan a trip.</p>
          )}

          <label className="block min-w-0">
            <span className="field-label">Departure 出発時刻</span>
            <input
              type="time"
              className="field-control tabular w-full min-w-0"
              min="06:00"
              max="22:30"
              step={60}
              value={timeText}
              onChange={(e) => setTimeText(e.target.value)}
              onBlur={() => commitTime()}
            />
          </label>
          <p className="-mt-1 text-[0.7rem] text-[#5b5040]">Service day 06:00–22:30; times outside are clamped.</p>

          <div className="min-w-0">
            <p id="pace-label" className="field-label">
              Transfer Pace 乗換
            </p>
            <div
              role="group"
              aria-labelledby="pace-label"
              className="grid grid-cols-3 overflow-hidden rounded-[2px] border border-ink"
            >
              {PACES.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={pace === p.value}
                  onClick={() => handlePaceClick(p.value)}
                  className={`min-w-0 border-r border-ink px-1 py-1.5 text-center last:border-r-0 ${
                    pace === p.value ? 'bg-midori text-white' : 'bg-[#fffdf5] text-ink hover:bg-white'
                  }`}
                >
                  <span className="tabular block text-sm font-black">{p.value.toFixed(1)}×</span>
                  <span className="block text-[0.7rem] font-bold leading-tight">
                    {p.name} <span lang="ja">{p.ja}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#007a43]"
              checked={jrPass}
              onChange={(e) => setJrPass(e.target.checked)}
            />
            Japan Rail Pass <span lang="ja">ジャパン・レール・パス</span>
          </label>

          <button type="submit" className="desk-button desk-button-midori w-full">
            <Search aria-hidden="true" className="h-4 w-4" />
            Plan Route <span lang="ja">検索</span>
          </button>
        </form>

        <div aria-live="polite" className="border-t-2 border-dashed border-rule pt-3">
          <h3 className="mb-1.5 text-sm font-black">
            Itinerary <span lang="ja">行程</span>
          </h3>

          {viewed.kind === 'same-station' && (
            <p role="alert" className="border border-stamp bg-amber-100 px-2 py-1.5 text-sm font-bold text-stamp">
              Origin and destination must differ.
            </p>
          )}
          {viewed.kind === 'no-route' && (
            <p role="alert" className="border border-stamp bg-amber-100 px-2 py-1.5 text-sm font-bold text-stamp">
              No route found for these inputs on the 06:00-22:30 service day.
            </p>
          )}
          {viewed.kind === 'error' && (
            <p role="alert" className="border border-stamp bg-amber-100 px-2 py-1.5 text-sm font-bold text-stamp">
              {viewed.message}
            </p>
          )}
          {viewed.kind === 'itinerary' && (
            <>
              {alternative?.kind === 'itinerary' && (
                <p className="mb-1 text-xs font-black uppercase tracking-wider text-[#5b5040]">
                  {activeView === 'covered' ? 'Showing: JR Pass covered-only route' : 'Showing: fastest route'}
                </p>
              )}
              {renderLegs(viewed.itinerary, viewed.notes)}
            </>
          )}

          {primary.kind === 'itinerary' && alternative && (
            <section
              aria-label="JR Pass covered-only alternative"
              className="mt-3 border-2 border-dashed border-midori bg-[#eaf4ec] p-2"
            >
              <h3 className="text-sm font-black text-midori">
                JR Pass Covered-Only Alternative <span lang="ja">パス適用のみ</span>
              </h3>
              {alternative.kind === 'itinerary' ? (
                <AlternativeSummary
                  primary={primary.itinerary}
                  alternative={alternative.itinerary}
                  activeView={activeView}
                  onViewChange={onViewChange}
                  stationName={stationName}
                />
              ) : alternative.kind === 'no-route' ? (
                <p className="mt-1 text-sm font-bold">No pass-covered alternative exists.</p>
              ) : (
                <p className="mt-1 text-sm">Alternative unavailable.</p>
              )}
            </section>
          )}

          {primary.kind === 'itinerary' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="desk-button desk-button-blue" onClick={onOpenKippu}>
                <FileText aria-hidden="true" className="h-4 w-4" />
                Open Kippu Ticket Slip
              </button>
              <button type="button" className="desk-button" onClick={saveTrip}>
                <BookmarkPlus aria-hidden="true" className="h-4 w-4" />
                Save Trip Offline
              </button>
            </div>
          )}
        </div>

        <section aria-label="Saved trips pocket" className="border-t-2 border-dashed border-rule pt-3">
          <h3 className="flex items-center gap-1.5 text-sm font-black">
            <History aria-hidden="true" className="h-4 w-4" />
            Saved Trips Pocket <span lang="ja">保存した旅</span>
          </h3>

          {notices.length > 0 && (
            <ul role="status" className="mt-1 space-y-1">
              {notices.map((n) => (
                <li
                  key={n.id}
                  className={`flex items-start justify-between gap-2 border px-2 py-1 text-xs font-bold ${
                    n.tone === 'error'
                      ? 'border-stamp bg-[#fbe4e0] text-stamp'
                      : 'border-amber-600 bg-amber-100 text-[#6b4a00]'
                  }`}
                >
                  <span>{n.text}</span>
                  <button
                    type="button"
                    aria-label="Dismiss message"
                    onClick={() => setNotices((prev) => prev.filter((x) => x.id !== n.id))}
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {trips.length === 0 ? (
            <p className="mt-1 text-xs text-[#5b5040]">No saved trips yet.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {trips.map((trip) => (
                <li
                  key={trip.id}
                  className="flex items-center gap-2 border border-rule bg-[#fffdf5] px-2 py-1 text-xs"
                >
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block">
                      {stationName(trip.originStationId)}
                      <span aria-hidden="true"> → </span>
                      {stationName(trip.destinationStationId)}
                    </span>
                    <span className="tabular text-[#5b5040]">
                      {formatHHMM(trip.departureMinutes)} · {trip.transferPace.toFixed(1)}×
                      {trip.jrPassEnabled ? ' · JR Pass' : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="desk-button px-2 py-1 text-xs"
                    onClick={() =>
                      applyRequest({
                        originStationId: trip.originStationId,
                        destinationStationId: trip.destinationStationId,
                        departureMinutes: trip.departureMinutes,
                        transferPace: trip.transferPace,
                        jrPassEnabled: trip.jrPassEnabled,
                      })
                    }
                  >
                    <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    className="desk-button px-2 py-1 text-xs"
                    aria-label={`Delete saved trip ${stationName(trip.originStationId)} to ${stationName(
                      trip.destinationStationId
                    )}`}
                    onClick={() => deleteTrip(trip.id)}
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="border-t border-rule pt-2 text-[0.7rem] leading-snug text-[#5b5040]">
          {DISCLAIMER_TEXT}
        </p>
      </div>
    </section>
  );
}

function AlternativeSummary({
  primary,
  alternative,
  activeView,
  onViewChange,
  stationName,
}: {
  primary: Itinerary;
  alternative: Itinerary;
  activeView: RouteView;
  onViewChange: (view: RouteView) => void;
  stationName: (id: string) => string;
}) {
  const fastLast = primary.legs[primary.legs.length - 1];
  const altFirst = alternative.legs[0];
  const altLast = alternative.legs[alternative.legs.length - 1];
  if (!fastLast || !altFirst || !altLast) return null;
  const delta = altLast.alightMinutes - fastLast.alightMinutes;
  return (
    <div className="mt-1 text-sm">
      <p className="tabular">
        Arrive <b>{formatHHMM(altLast.alightMinutes)}</b>
        {delta > 0 ? ` (+${delta} min vs fastest)` : ' (same arrival as fastest)'} ·{' '}
        {alternative.legs.length} leg{alternative.legs.length === 1 ? '' : 's'} · surcharge{' '}
        <b className="text-midori">{formatYen(alternative.totalSurcharge)}</b>
      </p>
      <p className="text-xs text-[#5b5040]">
        {alternative.legs.map((l) => l.trainType).join(' → ')} ·{' '}
        {stationName(altFirst.boardStationId)} → {stationName(altLast.alightStationId)}
      </p>
      <button
        type="button"
        className="desk-button desk-button-midori mt-1.5"
        onClick={() => onViewChange(activeView === 'covered' ? 'primary' : 'covered')}
      >
        {activeView === 'covered' ? 'Back to fastest route' : 'Inspect covered-only route'}
      </button>
    </div>
  );
}

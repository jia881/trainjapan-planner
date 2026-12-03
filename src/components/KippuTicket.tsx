import { useEffect, useRef, useState, type Ref } from 'react';
import { Check, Download, Link2, Printer, Stamp } from 'lucide-react';
import type { Dataset, Itinerary, Leg, PlanRequest, Station } from '../engine/types';
import { formatHHMM } from '../engine/time';
import { encodePlanHash } from '../engine/shareHash';
import { DISCLAIMER_TEXT } from './Header';

interface KippuTicketProps {
  dataset: Dataset;
  itinerary: Itinerary;
  jrPassEnabled: boolean;
  /** Short label for which route this slip shows, e.g. "Fastest route". */
  routeLabel: string;
  /** The exact request behind this itinerary; encoded into the share link. */
  request: PlanRequest;
  ref?: Ref<HTMLElement>;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function formatYen(amount: number): string {
  return `¥${amount.toLocaleString('en-US')}`;
}

export function buildKippuText(
  dataset: Dataset,
  itinerary: Itinerary,
  jrPassEnabled: boolean,
  routeLabel: string
): string {
  const stations = new Map(dataset.stations.map((s) => [s.id, s]));
  const lines = new Map(dataset.lines.map((l) => [l.id, l]));
  const name = (id: string) => {
    const s = stations.get(id);
    return s ? `${s.nameEn} (${s.nameJa})` : id;
  };
  const first = itinerary.legs[0];
  const last = itinerary.legs[itinerary.legs.length - 1];
  const out: string[] = ['TrainJapan Planner - Kippu / 行程案内票', `Route: ${routeLabel}`, ''];
  if (first && last) {
    out.push(
      `From: ${name(first.boardStationId)}`,
      `To:   ${name(last.alightStationId)}`,
      `Depart ${formatHHMM(first.boardMinutes)}  Arrive ${formatHHMM(last.alightMinutes)}  Duration ${formatDuration(
        last.alightMinutes - first.boardMinutes
      )}  Transfers ${itinerary.legs.length - 1}`,
      ''
    );
  }
  itinerary.legs.forEach((leg, i) => {
    const line = lines.get(leg.lineId);
    out.push(
      `Leg ${i + 1}: ${leg.trainType} [${leg.serviceId}] ${line ? `${line.nameEn} ${line.nameJa}` : leg.lineId}`,
      `  ${formatHHMM(leg.boardMinutes)} ${name(leg.boardStationId)}`,
      `  ${formatHHMM(leg.alightMinutes)} ${name(leg.alightStationId)}`
    );
    if (jrPassEnabled) {
      out.push(leg.covered ? '  JR Pass: covered' : `  JR Pass: supplement ${formatYen(leg.surcharge ?? 0)}`);
    }
  });
  if (jrPassEnabled) out.push('', `Total supplement: ${formatYen(itinerary.totalSurcharge)}`);
  out.push('', DISCLAIMER_TEXT, '');
  return out.join('\r\n');
}

/** Full page URL carrying the plan hash, so the link reopens this exact trip offline. */
export function buildShareUrl(request: PlanRequest): string {
  const { origin, pathname, search } = window.location;
  const base = origin && origin !== 'null' ? `${origin}${pathname}${search}` : `${pathname}${search}`;
  return `${base}${encodePlanHash(request)}`;
}

/** Copies text with the async Clipboard API, falling back to a hidden textarea. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* permission denied or insecure context: try the fallback */
  }
  try {
    if (typeof document.execCommand !== 'function') return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function downloadText(filename: string, text: string): void {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function StationName({ station, fallback }: { station?: Station; fallback: string }) {
  return (
    <>
      <span className="font-bold">{station?.nameEn ?? fallback}</span>{' '}
      <span lang="ja" className="font-bold">
        {station?.nameJa}
      </span>
    </>
  );
}

export default function KippuTicket({
  dataset,
  itinerary,
  jrPassEnabled,
  routeLabel,
  request,
  ref,
}: KippuTicketProps) {
  // The stamp belongs to one itinerary: a new plan yields a new object and clears it.
  const [stampedItinerary, setStampedItinerary] = useState<Itinerary | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const stamped = stampedItinerary === itinerary;
  const shareUrl = buildShareUrl(request);

  async function handleCopy() {
    const ok = await copyText(shareUrl);
    clearTimeout(copyTimer.current);
    setCopyState(ok ? 'copied' : 'failed');
    copyTimer.current = setTimeout(() => setCopyState('idle'), 2000);
  }
  const stations = new Map(dataset.stations.map((s) => [s.id, s]));
  const lines = new Map(dataset.lines.map((l) => [l.id, l]));
  const first: Leg | undefined = itinerary.legs[0];
  const last: Leg | undefined = itinerary.legs[itinerary.legs.length - 1];

  if (!first || !last) return null;

  const origin = stations.get(first.boardStationId);
  const destination = stations.get(last.alightStationId);
  const duration = last.alightMinutes - first.boardMinutes;
  const transfers = itinerary.legs.length - 1;

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Kippu ticket slip"
      id="kippu-slip"
      className="kippu-print-root outline-none"
    >
      <div className="kippu-slip px-5 py-3" data-stamped={stamped ? 'true' : undefined}>
        <span aria-hidden="true" className="kippu-clip-notch" />
        {stamped && (
          <div
            className="kippu-gate-stamp"
            data-testid="kippu-gate-stamp"
            role="img"
            aria-label={`Gate inspection stamp 26.12.04 改札済 ${origin?.nameEn ?? first.boardStationId}`}
          >
            <span className="kippu-gate-stamp-date tabular">26.12.04</span>
            <span lang="ja" className="kippu-gate-stamp-mark">
              改札済
            </span>
            <span lang="ja" className="kippu-gate-stamp-station">
              {origin?.nameJa ?? first.boardStationId}
            </span>
            <span className="kippu-gate-stamp-station-en">{origin?.nameEn}</span>
          </div>
        )}
        <div className="flex items-start justify-between gap-2 border-b-2 border-midori pb-1">
          <div>
            <p className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-midori">
              Kippu · <span lang="ja">行程案内票</span>
            </p>
            <p className="text-xs text-[#5b5040]">{routeLabel}</p>
          </div>
          <span lang="ja" className="kippu-stamp text-sm">
            控
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1">
            <p className="text-[0.65rem] uppercase tracking-wider text-[#5b5040]">
              From <span lang="ja">発</span>
            </p>
            <p className="text-lg leading-tight">
              <StationName station={origin} fallback={first.boardStationId} />
            </p>
          </div>
          <span aria-hidden="true" className="text-2xl font-black text-shinkansen">
            →
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.65rem] uppercase tracking-wider text-[#5b5040]">
              To <span lang="ja">着</span>
            </p>
            <p className="text-lg leading-tight">
              <StationName station={destination} fallback={last.alightStationId} />
            </p>
          </div>
        </div>

        <dl className="tabular mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-y border-dashed border-[#7d725b] py-1.5 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-[0.65rem] uppercase text-[#5b5040]">Depart</dt>
            <dd className="text-base font-bold">{formatHHMM(first.boardMinutes)}</dd>
          </div>
          <div>
            <dt className="text-[0.65rem] uppercase text-[#5b5040]">Arrive</dt>
            <dd className="text-base font-bold">{formatHHMM(last.alightMinutes)}</dd>
          </div>
          <div>
            <dt className="text-[0.65rem] uppercase text-[#5b5040]">Duration</dt>
            <dd className="text-base font-bold">{formatDuration(duration)}</dd>
          </div>
          <div>
            <dt className="text-[0.65rem] uppercase text-[#5b5040]">Transfers</dt>
            <dd className="text-base font-bold">{transfers}</dd>
          </div>
        </dl>

        <ol className="mt-2 space-y-2">
          {itinerary.legs.map((leg, i) => {
            const line = lines.get(leg.lineId);
            return (
              <li key={`${leg.serviceId}-${i}`} className="border-l-4 border-shinkansen pl-2 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="tabular text-xs font-bold text-[#5b5040]">LEG {i + 1}</span>
                  <span className="font-black text-shinkansen">{leg.trainType}</span>
                  <span className="tabular text-xs text-[#5b5040]">{leg.serviceId}</span>
                  {jrPassEnabled && leg.covered === true && (
                    <span className="tabular rounded-[2px] bg-midori px-1 text-[0.7rem] font-black text-white">
                      JR Pass covered
                    </span>
                  )}
                  {jrPassEnabled && leg.covered === false && (
                    <span className="tabular rounded-[2px] bg-stamp px-1 text-[0.7rem] font-black text-white">
                      +{formatYen(leg.surcharge ?? 0)} supplement
                    </span>
                  )}
                </p>
                <p className="text-xs text-[#5b5040]">
                  {line?.nameEn} <span lang="ja">{line?.nameJa}</span>
                </p>
                <p className="tabular">
                  <span className="font-bold">{formatHHMM(leg.boardMinutes)}</span>{' '}
                  <StationName station={stations.get(leg.boardStationId)} fallback={leg.boardStationId} />
                </p>
                <p className="tabular">
                  <span className="font-bold">{formatHHMM(leg.alightMinutes)}</span>{' '}
                  <StationName station={stations.get(leg.alightStationId)} fallback={leg.alightStationId} />
                </p>
              </li>
            );
          })}
        </ol>

        {jrPassEnabled && (
          <p className="tabular mt-2 flex items-baseline justify-between border-t border-dashed border-[#7d725b] pt-1.5 text-sm font-bold">
            <span>
              Total supplement <span lang="ja">特急券等 合計</span>
            </span>
            <span className={itinerary.totalSurcharge > 0 ? 'text-stamp' : 'text-midori'}>
              {formatYen(itinerary.totalSurcharge)}
            </span>
          </p>
        )}

        <div className="kippu-perforation mt-3" aria-hidden="true" />
        <p className="mt-1.5 text-[0.7rem] leading-snug text-[#5b5040]">{DISCLAIMER_TEXT}</p>
      </div>

      <div className="no-print mt-3 flex flex-wrap gap-2">
        <button type="button" className="desk-button desk-button-blue" onClick={() => window.print()}>
          <Printer aria-hidden="true" className="h-4 w-4" />
          Print Pocket Slip
        </button>
        <button
          type="button"
          className="desk-button"
          onClick={() =>
            downloadText(
              'trainjapan-kippu.txt',
              buildKippuText(dataset, itinerary, jrPassEnabled, routeLabel)
            )
          }
        >
          <Download aria-hidden="true" className="h-4 w-4" />
          Export .txt
        </button>
        <button
          type="button"
          className={`desk-button ${stamped ? 'desk-button-stamp' : ''}`}
          aria-pressed={stamped}
          onClick={() => setStampedItinerary(stamped ? null : itinerary)}
        >
          <Stamp aria-hidden="true" className="h-4 w-4" />
          Stamp <span lang="ja">改札入鋏</span>
        </button>
        <button type="button" className="desk-button" onClick={() => void handleCopy()}>
          {copyState === 'copied' ? (
            <Check aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Link2 aria-hidden="true" className="h-4 w-4" />
          )}
          Copy Share Link
        </button>
      </div>
      <div className="no-print mt-2 flex min-w-0 items-center gap-2">
        <input
          readOnly
          aria-label="Share link"
          value={shareUrl}
          onFocus={(e) => e.currentTarget.select()}
          className="field-control tabular min-w-0 flex-1 text-xs"
        />
        <span role="status" className="shrink-0 whitespace-nowrap text-xs font-black text-midori">
          {copyState === 'copied' && 'Link Copied!'}
          {copyState === 'failed' && <span className="text-stamp">Copy blocked: select the link</span>}
        </span>
      </div>
    </section>
  );
}

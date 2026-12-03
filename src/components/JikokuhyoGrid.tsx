import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Dataset, Direction, JrPassRule, Leg, Service } from '../engine/types';
import { formatHHMM } from '../engine/time';

interface JikokuhyoGridProps {
  dataset: Dataset;
  lineId: string;
  direction: Direction;
  onLineChange: (lineId: string) => void;
  onDirectionChange: (direction: Direction) => void;
  /** Leg to mark with red grease-pencil circles; its column is highlighted and scrolled into view. */
  selectedLeg: Leg | null;
  /** When true, columns show JR / +¥ badges from the pass rules (Requirement 10.10). */
  jrPassEnabled: boolean;
  /** When given, stop cells become buttons and the action bar offers "Plan from here". */
  onPickDeparture?: (stationId: string, minutes: number) => void;
}

const DIRECTIONS: { value: Direction; en: string; ja: string }[] = [
  { value: 'Down', en: 'Down', ja: '下り' },
  { value: 'Up', en: 'Up', ja: '上り' },
];

function serviceNumber(service: Service): string {
  const match = /(\d+)$/.exec(service.id);
  return match ? match[1]! : service.id;
}

function formatYen(amount: number): string {
  return `¥${amount.toLocaleString('en-US')}`;
}

function LegendItem({ symbol, children }: { symbol: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className="tabular inline-flex min-w-[1.9rem] items-center justify-center rounded-[2px] border border-rule bg-white px-1 text-sm font-bold">
        {symbol}
      </span>
      <span>{children}</span>
    </li>
  );
}

export default function JikokuhyoGrid({
  dataset,
  lineId,
  direction,
  onLineChange,
  onDirectionChange,
  selectedLeg,
  jrPassEnabled,
  onPickDeparture,
}: JikokuhyoGridProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ serviceId: string; stationId: string } | null>(null);

  const line = dataset.lines.find((l) => l.id === lineId) ?? dataset.lines[0];
  const stationById = useMemo(
    () => new Map(dataset.stations.map((s) => [s.id, s])),
    [dataset.stations]
  );
  const ruleByType = useMemo(() => {
    const map = new Map<string, JrPassRule>();
    for (const rule of dataset.passRules.rules) map.set(rule.trainType, rule);
    return map;
  }, [dataset.passRules.rules]);

  const rowStationIds = useMemo(() => {
    if (!line) return [];
    return direction === 'Down' ? [...line.stationIds] : [...line.stationIds].reverse();
  }, [line, direction]);

  const services = useMemo(() => {
    if (!line) return [];
    return dataset.services
      .filter((s) => s.lineId === line.id && s.direction === direction)
      .sort((a, b) => {
        const diff = (a.stops[0]?.minutes ?? 0) - (b.stops[0]?.minutes ?? 0);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
  }, [dataset.services, line, direction]);

  const activeLeg =
    selectedLeg && selectedLeg.lineId === line?.id && services.some((s) => s.id === selectedLeg.serviceId)
      ? selectedLeg
      : null;

  // A picked cell only counts while its column is on screen (line or direction may have changed).
  const pickedService = picked ? services.find((s) => s.id === picked.serviceId) : undefined;
  const pickedStop =
    picked && pickedService
      ? pickedService.stops.find((s) => s.stationId === picked.stationId && s.passThrough !== true)
      : undefined;
  const pickedStation = picked ? stationById.get(picked.stationId) : undefined;

  // Bring the selected column into view (guarded: jsdom has no scrollIntoView).
  const activeServiceId = activeLeg?.serviceId;
  useEffect(() => {
    if (!activeServiceId || !scrollerRef.current) return;
    const header = Array.from(
      scrollerRef.current.querySelectorAll<HTMLElement>('[data-service-header]')
    ).find((el) => el.dataset.serviceHeader === activeServiceId);
    if (header && typeof header.scrollIntoView === 'function') {
      header.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [activeServiceId, lineId, direction]);

  return (
    <section
      aria-label="Paper Jikokuhyo timetable"
      className="paper-card flex min-h-0 flex-col overflow-hidden"
    >
      <div className="border-b-2 border-ink bg-paper-deep px-3 pt-2">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black tracking-wide">
            Jikokuhyo <span lang="ja">時刻表</span>
          </h2>
          <div
            role="group"
            aria-label="Direction"
            className="inline-flex overflow-hidden rounded-[2px] border border-ink"
          >
            {DIRECTIONS.map((d) => (
              <button
                key={d.value}
                type="button"
                aria-pressed={direction === d.value}
                onClick={() => onDirectionChange(d.value)}
                className={`px-3 py-1 text-sm font-bold ${
                  direction === d.value
                    ? 'bg-shinkansen text-white'
                    : 'bg-[#fffdf5] text-ink hover:bg-white'
                }`}
              >
                {d.en} <span lang="ja">{d.ja}</span>
              </button>
            ))}
          </div>
        </div>

        <div role="tablist" aria-label="Line" className="flex gap-1 overflow-x-auto pb-0">
          {dataset.lines.map((l) => {
            const active = l.id === line?.id;
            return (
              <button
                key={l.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onLineChange(l.id)}
                className={`shrink-0 rounded-t-[3px] border border-b-0 px-2.5 py-1 text-left text-xs leading-tight ${
                  active
                    ? 'border-ink bg-[#fbf7ea] font-bold text-ink'
                    : 'border-rule bg-paper-deep/60 text-[#5b5040] hover:bg-[#fbf7ea]'
                }`}
              >
                <span className="block">{l.nameEn}</span>
                <span lang="ja" className="block">
                  {l.nameJa}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <ul
        aria-label="Legend"
        className="flex flex-wrap gap-x-4 gap-y-1 border-b border-rule bg-[#f1e9d2] px-3 py-1.5 text-[0.7rem] leading-tight"
      >
        <LegendItem symbol="レ">
          Pass-through / non-stop <span lang="ja">通過</span>
        </LegendItem>
        <LegendItem symbol="∥">
          Bypassed / does not serve <span lang="ja">不通</span>
        </LegendItem>
        <LegendItem symbol={<span lang="ja">指</span>}>
          All-reserved <span lang="ja">全席指定</span>
        </LegendItem>
        <LegendItem symbol={<span className="text-midori">JR</span>}>JR Pass covered</LegendItem>
        <LegendItem symbol={<span className="text-shinkansen">+¥</span>}>
          JR Pass supplement required
        </LegendItem>
        <LegendItem symbol={<span className="text-stamp">○</span>}>
          Selected itinerary boarding / alighting
        </LegendItem>
      </ul>

      <div ref={scrollerRef} className="min-h-0 flex-1 overflow-auto" tabIndex={0} aria-label="Timetable sheet scroll area">
        {line && services.length > 0 ? (
          <table className="jikokuhyo-table w-max min-w-full">
            <caption className="sr-only">
              {line.nameEn} {direction} timetable
            </caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 top-0 z-30 min-w-[10.5rem] bg-paper-deep px-2 py-1 text-left align-bottom"
                >
                  <span className="block text-[0.7rem] font-bold uppercase tracking-wider text-[#5b5040]">
                    {direction === 'Down' ? 'Down 下り' : 'Up 上り'}
                  </span>
                  <span className="block text-xs">Station <span lang="ja">駅名</span></span>
                </th>
                {services.map((service) => {
                  const rule = ruleByType.get(service.trainType);
                  const selected = activeLeg?.serviceId === service.id;
                  return (
                    <th
                      key={service.id}
                      scope="col"
                      data-service-header={service.id}
                      data-selected={selected ? 'true' : undefined}
                      title={service.id}
                      className={`sticky top-0 z-20 min-w-[4.6rem] px-1 py-1 text-center align-bottom ${
                        selected ? 'bg-[#d9ecdf]' : 'bg-paper-deep'
                      }`}
                    >
                      <span className="block text-[0.7rem] font-black leading-tight text-shinkansen">
                        {service.trainType}
                      </span>
                      <span className="tabular block text-xs font-bold">No.{serviceNumber(service)}</span>
                      <span className="mt-0.5 flex min-h-[1.1rem] flex-wrap items-center justify-center gap-0.5">
                        {service.reservedSeatOnly && (
                          <span
                            lang="ja"
                            aria-label="All seats reserved"
                            className="rounded-[2px] border border-ink bg-white px-1 text-[0.7rem] font-black leading-tight"
                          >
                            指
                          </span>
                        )}
                        {jrPassEnabled && rule && rule.covered && (
                          <span
                            aria-label="Covered by JR Pass"
                            className="tabular rounded-[2px] bg-midori px-1 text-[0.65rem] font-black leading-tight text-white"
                          >
                            JR
                          </span>
                        )}
                        {jrPassEnabled && rule && !rule.covered && (
                          <span
                            aria-label={`JR Pass supplement ${formatYen(rule.surchargeJpy ?? 0)}`}
                            className="tabular rounded-[2px] bg-shinkansen px-1 text-[0.65rem] font-black leading-tight text-white"
                          >
                            +{formatYen(rule.surchargeJpy ?? 0)}
                          </span>
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rowStationIds.map((stationId) => {
                const station = stationById.get(stationId);
                const isTerminus =
                  stationId === rowStationIds[0] || stationId === rowStationIds[rowStationIds.length - 1];
                const isBoard = activeLeg?.boardStationId === stationId;
                const isAlight = activeLeg?.alightStationId === stationId;
                return (
                  <tr key={stationId} data-station-row={stationId}>
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 px-2 py-1 text-left font-normal ${
                        isBoard || isAlight ? 'bg-[#f6dcd8]' : 'bg-[#f1e9d2]'
                      } ${isTerminus ? 'font-bold' : ''}`}
                    >
                      <span className="block leading-tight">{station?.nameEn ?? stationId}</span>
                      <span lang="ja" className="block text-xs leading-tight text-[#5b5040]">
                        {station?.nameJa}
                      </span>
                    </th>
                    {services.map((service) => {
                      const stop = service.stops.find((s) => s.stationId === stationId);
                      const selected = activeLeg?.serviceId === service.id;
                      let content: ReactNode;
                      if (!stop) {
                        content = (
                          <span aria-label="Does not serve" className="tabular text-[#8f8267]">
                            ∥
                          </span>
                        );
                      } else if (stop.passThrough === true) {
                        content = (
                          <span aria-label="Passes without stopping" className="tabular font-bold text-[#6a5f4a]">
                            レ
                          </span>
                        );
                      } else {
                        const time = formatHHMM(stop.minutes);
                        const boardCell =
                          activeLeg !== null && selected && isBoard && stop.minutes === activeLeg.boardMinutes;
                        const alightCell =
                          activeLeg !== null && selected && isAlight && stop.minutes === activeLeg.alightMinutes;
                        const circled = boardCell || alightCell;
                        const role = boardCell ? 'board' : 'alight';
                        const label = circled ? (
                          <span
                            className="grease-circle tabular"
                            data-circle={role}
                            title={role === 'board' ? 'Boarding' : 'Alighting'}
                          >
                            {time}
                          </span>
                        ) : (
                          <span className="tabular">{time}</span>
                        );
                        const isPicked = picked?.serviceId === service.id && picked.stationId === stationId;
                        content = onPickDeparture ? (
                          <button
                            type="button"
                            aria-pressed={isPicked}
                            aria-label={`Select ${service.trainType} No.${serviceNumber(service)} at ${
                              station?.nameEn ?? stationId
                            } ${time}`}
                            data-stop-cell
                            onClick={() => setPicked(isPicked ? null : { serviceId: service.id, stationId })}
                            className={`min-w-[3.4rem] cursor-pointer rounded-[2px] px-1 py-0.5 hover:bg-[#fff6d6] ${
                              isPicked ? 'bg-[#fff0b8] outline outline-2 outline-ink' : ''
                            }`}
                          >
                            {label}
                          </button>
                        ) : (
                          label
                        );
                      }
                      return (
                        <td
                          key={service.id}
                          data-selected={selected ? 'true' : undefined}
                          className={`px-1 py-1 text-center ${selected ? 'bg-[#e4f1e8]' : 'bg-transparent'}`}
                        >
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="p-4 text-sm">No services in this direction.</p>
        )}
      </div>

      {onPickDeparture && pickedService && pickedStop && (
        <div
          role="region"
          aria-label="Selected timetable cell"
          className="no-print flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-t-2 border-ink bg-[#f1e9d2] px-3 py-1.5 text-sm"
        >
          <p className="tabular min-w-0 flex-1">
            Selected:{' '}
            <b>
              {pickedService.trainType} No.{serviceNumber(pickedService)}
            </b>{' '}
            · {pickedStation?.nameEn ?? picked?.stationId} (<span lang="ja">{pickedStation?.nameJa}</span>){' '}
            <b>{formatHHMM(pickedStop.minutes)}</b>
          </p>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              className="desk-button desk-button-midori px-2 py-1 text-xs"
              onClick={() => {
                onPickDeparture(pickedStop.stationId, pickedStop.minutes);
                setPicked(null);
              }}
            >
              Plan from here <span lang="ja">(ここから検索)</span>
            </button>
            <button type="button" className="desk-button px-2 py-1 text-xs" onClick={() => setPicked(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

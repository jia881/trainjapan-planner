import { useMemo, useState } from 'react';
import type { Dataset, Direction, JrPassRule, Leg, Service } from '../engine/types';
import { SERVICE_END_MINUTES, SERVICE_START_MINUTES, formatHHMM } from '../engine/time';

interface TrainDiagramProps {
  dataset: Dataset;
  lineId: string;
  direction: Direction;
  onLineChange: (lineId: string) => void;
  onDirectionChange: (direction: Direction) => void;
  /** Leg to overlay in grease-pencil red when it belongs to the active line and direction. */
  selectedLeg: Leg | null;
  /** When true, the inspector shows JR / +¥ status from the pass rules. */
  jrPassEnabled: boolean;
  /** Called from the inspector to start a plan from a train's first stop. */
  onPickDeparture?: (stationId: string, minutes: number) => void;
}

const DIRECTIONS: { value: Direction; en: string; ja: string }[] = [
  { value: 'Down', en: 'Down', ja: '下り' },
  { value: 'Up', en: 'Up', ja: '上り' },
];

const COLOR_BLUE = '#005bac';
const COLOR_GREEN = '#007a43';
const COLOR_RED = '#c0272d';
const COLOR_BROWN = '#5b5040';

const LEGEND: { label: string; ja: string; color: string }[] = [
  { label: 'Nozomi / Mizuho', ja: 'のぞみ・みずほ', color: COLOR_BLUE },
  { label: 'Hikari / Sakura', ja: 'ひかり・さくら', color: COLOR_GREEN },
  { label: 'Hayabusa / Kagayaki', ja: 'はやぶさ・かがやき', color: COLOR_RED },
  { label: 'Other', ja: 'その他', color: COLOR_BROWN },
];

function trainColor(trainType: string): string {
  switch (trainType) {
    case 'Nozomi':
    case 'Mizuho':
      return COLOR_BLUE;
    case 'Hikari':
    case 'Sakura':
      return COLOR_GREEN;
    case 'Hayabusa':
    case 'Kagayaki':
      return COLOR_RED;
    default:
      return COLOR_BROWN;
  }
}

function serviceNumber(service: Service): string {
  const match = /(\d+)$/.exec(service.id);
  return match ? match[1]! : service.id;
}

function formatYen(amount: number): string {
  return `¥${amount.toLocaleString('en-US')}`;
}

// SVG geometry (viewBox units).
const WIDTH = 960;
const MARGIN_LEFT = 168;
const MARGIN_RIGHT = 28;
const MARGIN_TOP = 34;
const MARGIN_BOTTOM = 18;
const ROW_STEP = 34;
const BADGE_W = 40;
const BADGE_H = 16;

const PLOT_WIDTH = WIDTH - MARGIN_LEFT - MARGIN_RIGHT;
const AXIS_SPAN = SERVICE_END_MINUTES - SERVICE_START_MINUTES;
const HOUR_TICKS: number[] = [];
for (let m = SERVICE_START_MINUTES; m < SERVICE_END_MINUTES; m += 120) HOUR_TICKS.push(m);

function xFor(minutes: number): number {
  const clamped = Math.min(SERVICE_END_MINUTES, Math.max(SERVICE_START_MINUTES, minutes));
  return MARGIN_LEFT + ((clamped - SERVICE_START_MINUTES) / AXIS_SPAN) * PLOT_WIDTH;
}

function clampBadgeX(cx: number): number {
  return Math.min(WIDTH - MARGIN_RIGHT / 2 - BADGE_W / 2, Math.max(MARGIN_LEFT, cx));
}

export default function TrainDiagram({
  dataset,
  lineId,
  direction,
  onLineChange,
  onDirectionChange,
  selectedLeg,
  jrPassEnabled,
  onPickDeparture,
}: TrainDiagramProps) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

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
  const rowIndex = useMemo(
    () => new Map(rowStationIds.map((id, i) => [id, i])),
    [rowStationIds]
  );

  const services = useMemo(() => {
    if (!line) return [];
    return dataset.services
      .filter((s) => s.lineId === line.id && s.direction === direction)
      .sort((a, b) => {
        const diff = (a.stops[0]?.minutes ?? 0) - (b.stops[0]?.minutes ?? 0);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
  }, [dataset.services, line, direction]);

  const height = MARGIN_TOP + Math.max(rowStationIds.length - 1, 0) * ROW_STEP + MARGIN_BOTTOM + 8;
  const yFor = (stationId: string): number => MARGIN_TOP + (rowIndex.get(stationId) ?? 0) * ROW_STEP;

  const activeLeg =
    selectedLeg && selectedLeg.lineId === line?.id && services.some((s) => s.id === selectedLeg.serviceId)
      ? selectedLeg
      : null;
  const activeService = activeLeg ? services.find((s) => s.id === activeLeg.serviceId) : undefined;

  // Sub-segment of the selected leg: stops from boarding to alighting, in service order.
  const legPoints = useMemo(() => {
    if (!activeLeg || !activeService) return null;
    const stops = activeService.stops;
    const from = stops.findIndex(
      (s) => s.stationId === activeLeg.boardStationId && s.minutes === activeLeg.boardMinutes
    );
    const to = stops.findIndex(
      (s, i) => i > from && s.stationId === activeLeg.alightStationId && s.minutes === activeLeg.alightMinutes
    );
    if (from < 0 || to < 0) return null;
    return stops
      .slice(from, to + 1)
      .map((s) => `${xFor(s.minutes).toFixed(1)},${yFor(s.stationId)}`)
      .join(' ');
  }, [activeLeg, activeService, rowIndex]);

  const inspected: Service | undefined =
    services.find((s) => s.id === (hoverId ?? pinnedId)) ?? activeService;
  const inspectedRule = inspected ? ruleByType.get(inspected.trainType) : undefined;
  const inspectedFirst = inspected?.stops[0];
  const inspectedLast = inspected?.stops[inspected.stops.length - 1];
  const stationLabel = (id: string | undefined) => {
    const s = id ? stationById.get(id) : undefined;
    return s ? `${s.nameEn} ${s.nameJa}` : (id ?? '');
  };

  function togglePinned(id: string) {
    setPinnedId((cur) => (cur === id ? null : id));
  }

  const boardX = activeLeg ? xFor(activeLeg.boardMinutes) : 0;
  const boardY = activeLeg ? yFor(activeLeg.boardStationId) : 0;
  const alightX = activeLeg ? xFor(activeLeg.alightMinutes) : 0;
  const alightY = activeLeg ? yFor(activeLeg.alightStationId) : 0;
  // Badges sit above their node, unless the node is on the top row, then below.
  const badgeY = (y: number) => (y - BADGE_H - 9 < 4 ? y + 9 : y - BADGE_H - 9);

  return (
    <section
      aria-label="Train diagram 列車ダイヤ"
      className="paper-card flex min-h-0 flex-col overflow-hidden"
    >
      <div className="border-b-2 border-ink bg-paper-deep px-3 pt-2">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black tracking-wide">
            Train Diagram <span lang="ja">列車ダイヤ</span>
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

      <div className="min-h-0 flex-1 overflow-auto" tabIndex={0} aria-label="Train diagram scroll area">
        {line && services.length > 0 ? (
          <svg
            role="img"
            aria-label={`${line.nameEn} ${direction} train diagram, 06:00 to 22:30`}
            viewBox={`0 0 ${WIDTH} ${height}`}
            className="block h-auto w-full min-w-[720px] select-none"
            data-testid="train-diagram-svg"
          >
            <rect x={0} y={0} width={WIDTH} height={height} fill="#fbf7ea" />

            {/* Hourly gridlines and axis labels. */}
            {HOUR_TICKS.map((m) => (
              <g key={m} data-hour-grid={m}>
                <line
                  x1={xFor(m)}
                  x2={xFor(m)}
                  y1={MARGIN_TOP - 10}
                  y2={height - MARGIN_BOTTOM + 4}
                  stroke="#b9ad94"
                  strokeWidth={1}
                  strokeDasharray={m % 360 === 0 ? undefined : '2 3'}
                />
                <text
                  x={xFor(m)}
                  y={MARGIN_TOP - 16}
                  textAnchor="middle"
                  className="tabular"
                  fontSize={11}
                  fontWeight={700}
                  fill="#5b5040"
                >
                  {formatHHMM(m)}
                </text>
              </g>
            ))}

            {/* Station guide lines and bilingual labels. */}
            {rowStationIds.map((id, i) => {
              const station = stationById.get(id);
              const y = MARGIN_TOP + i * ROW_STEP;
              const highlighted = activeLeg?.boardStationId === id || activeLeg?.alightStationId === id;
              const terminus = i === 0 || i === rowStationIds.length - 1;
              return (
                <g key={id} data-station-row={id}>
                  {highlighted && (
                    <rect
                      x={4}
                      y={y - ROW_STEP / 2 + 2}
                      width={WIDTH - 8}
                      height={ROW_STEP - 4}
                      fill="#f6dcd8"
                      opacity={0.6}
                    />
                  )}
                  <line
                    x1={MARGIN_LEFT - 6}
                    x2={WIDTH - MARGIN_RIGHT}
                    y1={y}
                    y2={y}
                    stroke="#8f8267"
                    strokeWidth={0.8}
                  />
                  <text
                    x={MARGIN_LEFT - 12}
                    y={y - 2}
                    textAnchor="end"
                    fontSize={11}
                    fontWeight={terminus ? 700 : 400}
                    fill="#1f1a14"
                  >
                    {station?.nameEn ?? id}
                  </text>
                  <text x={MARGIN_LEFT - 12} y={y + 10} textAnchor="end" fontSize={10} fill="#5b5040">
                    {station?.nameJa}
                  </text>
                </g>
              );
            })}

            {/* Train stringlines. */}
            {services.map((service) => {
              const color = trainColor(service.trainType);
              const active = service.id === inspected?.id;
              const dim = inspected !== undefined && !active;
              const points = service.stops
                .filter((s) => rowIndex.has(s.stationId))
                .map((s) => `${xFor(s.minutes).toFixed(1)},${yFor(s.stationId)}`)
                .join(' ');
              return (
                <g
                  key={service.id}
                  data-service-group={service.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${service.trainType} No.${serviceNumber(service)}`}
                  aria-pressed={pinnedId === service.id}
                  className="cursor-pointer outline-none"
                  opacity={dim ? 0.35 : 1}
                  onMouseEnter={() => setHoverId(service.id)}
                  onMouseLeave={() => setHoverId((cur) => (cur === service.id ? null : cur))}
                  onFocus={() => setHoverId(service.id)}
                  onBlur={() => setHoverId((cur) => (cur === service.id ? null : cur))}
                  onClick={() => togglePinned(service.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      togglePinned(service.id);
                    }
                  }}
                >
                  <polyline
                    points={points}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={10}
                    strokeLinejoin="round"
                    data-service-hit={service.id}
                  />
                  <polyline
                    points={points}
                    fill="none"
                    stroke={color}
                    strokeWidth={active ? 3 : 1.6}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    data-service-line={service.id}
                    data-train-type={service.trainType}
                  />
                  {service.stops.map((stop) =>
                    stop.passThrough === true || !rowIndex.has(stop.stationId) ? null : (
                      <circle
                        key={stop.stationId}
                        cx={xFor(stop.minutes)}
                        cy={yFor(stop.stationId)}
                        r={active ? 3 : 2}
                        fill={color}
                        data-stop-dot={service.id}
                      />
                    )
                  )}
                </g>
              );
            })}

            {/* Selected leg overlay: grease-pencil red segment, double ring nodes and time badges. */}
            {activeLeg && legPoints && (
              <g data-selected-leg={activeLeg.serviceId} pointerEvents="none">
                <polyline
                  points={legPoints}
                  fill="none"
                  stroke={COLOR_RED}
                  strokeWidth={4}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  data-leg-highlight
                />
                {[
                  { x: boardX, y: boardY, role: 'board', minutes: activeLeg.boardMinutes },
                  { x: alightX, y: alightY, role: 'alight', minutes: activeLeg.alightMinutes },
                ].map((node) => {
                  const bx = clampBadgeX(node.x);
                  const by = badgeY(node.y);
                  return (
                    <g key={node.role} data-leg-node={node.role}>
                      <circle cx={node.x} cy={node.y} r={8} fill="none" stroke={COLOR_RED} strokeWidth={2} />
                      <circle cx={node.x} cy={node.y} r={4.5} fill="#fbf7ea" stroke={COLOR_RED} strokeWidth={2} />
                      <rect
                        x={bx - BADGE_W / 2}
                        y={by}
                        width={BADGE_W}
                        height={BADGE_H}
                        rx={2}
                        fill={COLOR_RED}
                      />
                      <text
                        x={bx}
                        y={by + 12}
                        textAnchor="middle"
                        className="tabular"
                        fontSize={11}
                        fontWeight={700}
                        fill="#ffffff"
                      >
                        {formatHHMM(node.minutes)}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}
          </svg>
        ) : (
          <p className="p-4 text-sm">No services in this direction.</p>
        )}
      </div>

      <div
        aria-label="Train inspector"
        aria-live="polite"
        className="shrink-0 space-y-1.5 border-t-2 border-ink bg-[#f1e9d2] px-3 py-1.5 text-xs"
      >
        {inspected && inspectedFirst && inspectedLast ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="train-inspector">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-5 rounded-[1px]"
              style={{ backgroundColor: trainColor(inspected.trainType) }}
            />
            <span className="font-black">{inspected.trainType}</span>
            <span className="tabular font-bold">No.{serviceNumber(inspected)}</span>
            <span className="tabular">
              <b>{formatHHMM(inspectedFirst.minutes)}</b> {stationLabel(inspectedFirst.stationId)}
              <span aria-hidden="true" className="mx-1 text-shinkansen">
                →
              </span>
              <b>{formatHHMM(inspectedLast.minutes)}</b> {stationLabel(inspectedLast.stationId)}
            </span>
            {inspected.reservedSeatOnly && (
              <span
                lang="ja"
                aria-label="All seats reserved"
                className="rounded-[2px] border border-ink bg-white px-1 font-black leading-tight"
              >
                指
              </span>
            )}
            {jrPassEnabled && inspectedRule && inspectedRule.covered && (
              <span
                aria-label="Covered by JR Pass"
                className="tabular rounded-[2px] bg-midori px-1 text-[0.65rem] font-black leading-tight text-white"
              >
                JR
              </span>
            )}
            {jrPassEnabled && inspectedRule && !inspectedRule.covered && (
              <span
                aria-label={`JR Pass supplement ${formatYen(inspectedRule.surchargeJpy ?? 0)}`}
                className="tabular rounded-[2px] bg-shinkansen px-1 text-[0.65rem] font-black leading-tight text-white"
              >
                +{formatYen(inspectedRule.surchargeJpy ?? 0)}
              </span>
            )}
            {onPickDeparture && (
              <button
                type="button"
                className="desk-button ml-auto px-2 py-0.5 text-xs"
                onClick={() => onPickDeparture(inspectedFirst.stationId, inspectedFirst.minutes)}
              >
                Plan from first stop <span lang="ja">始発から検索</span>
              </button>
            )}
          </div>
        ) : (
          <p className="text-[#5b5040]">
            Hover or click a train line to inspect it. <span lang="ja">列車線を選択</span>
          </p>
        )}

        <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1 leading-tight">
          {LEGEND.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-1 w-5 rounded-[1px]"
                style={{ backgroundColor: item.color }}
              />
              <span>
                {item.label} <span lang="ja">{item.ja}</span>
              </span>
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="tabular font-bold">
              ●
            </span>
            <span>
              Stops here (no dot = pass-through <span lang="ja">通過</span>)
            </span>
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-1 w-5 rounded-[1px] bg-stamp" />
            <span>
              Selected leg <span lang="ja">選択区間</span>
            </span>
          </li>
        </ul>
      </div>
    </section>
  );
}

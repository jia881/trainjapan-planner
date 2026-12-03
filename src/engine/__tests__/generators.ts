// Shared test generators and the brute-force reference oracle for the routing properties.
// Test-only module: it is imported by *.test.ts files and never bundled into the app.
import { expect } from "vitest";
import * as fc from "fast-check";
import type {
  Dataset,
  JrPassRule,
  Leg,
  PlanRequest,
  Service,
  StopTime,
  TransferPace,
} from "../types";

export const MAX_STATIONS = 6;
export const MAX_STOPS = 6;
export const PACES: TransferPace[] = [0.8, 1.0, 1.5];
const RULE_TYPES = ["Nozomi", "Mizuho", "Hikari", "Sakura"] as const;
// "Local" deliberately has no entry in the pass rules table.
const TRAIN_TYPES = [...RULE_TYPES, "Local"] as const;

const boolArray = fc.array(fc.boolean(), { minLength: MAX_STOPS, maxLength: MAX_STOPS });

const serviceSpecArb = fc.record({
  lineIdx: fc.integer({ min: 0, max: 1 }),
  trainIdx: fc.integer({ min: 0, max: TRAIN_TYPES.length - 1 }),
  reserved: fc.boolean(),
  /** Which of the line's stations this Service calls at. */
  callMask: boolArray,
  /** Which called stops are pass-through. */
  passMask: boolArray,
  /** Departure time from the first stop; later stops add the gaps (cumulative, capped at 1350). */
  start: fc.integer({ min: 360, max: 1200 }),
  gaps: fc.array(fc.integer({ min: 1, max: 30 }), {
    minLength: MAX_STOPS,
    maxLength: MAX_STOPS,
  }),
});

const ruleSpecArb = fc.record({
  covered: fc.boolean(),
  surcharge: fc.integer({ min: 100, max: 5000 }),
});

export const datasetSpecArb = fc.record({
  stationCount: fc.integer({ min: 4, max: MAX_STATIONS }),
  lineMasks: fc.tuple(boolArray, boolArray),
  services: fc.array(serviceSpecArb, { minLength: 8, maxLength: 14 }),
  sameLineMinutes: fc.array(fc.integer({ min: 0, max: 12 }), {
    minLength: MAX_STATIONS,
    maxLength: MAX_STATIONS,
  }),
  interLineMinutes: fc.array(fc.integer({ min: 0, max: 15 }), {
    minLength: MAX_STATIONS,
    maxLength: MAX_STATIONS,
  }),
  rules: fc.array(ruleSpecArb, { minLength: RULE_TYPES.length, maxLength: RULE_TYPES.length }),
});

export interface DatasetSpec {
  stationCount: number;
  lineMasks: [boolean[], boolean[]];
  services: Array<{
    lineIdx: number;
    trainIdx: number;
    reserved: boolean;
    callMask: boolean[];
    passMask: boolean[];
    start: number;
    gaps: number[];
  }>;
  sameLineMinutes: number[];
  interLineMinutes: number[];
  rules: Array<{
    covered: boolean;
    surcharge: number;
  }>;
}

/** Builds a valid Dataset (2 lines, 4-6 stations, 8-14 services) from a generated spec. */
export function buildDataset(spec: DatasetSpec): Dataset {
  const n = spec.stationCount;
  const stations = Array.from({ length: n }, (_, i) => ({
    id: `STA_G${i}`,
    nameEn: `Gen ${i}`,
    nameJa: `生成${i}`,
  }));
  const stationIds = stations.map((s) => s.id);

  // Station 0 is shared by both lines so that every pair of lines can interchange.
  const lines = spec.lineMasks.map((mask, k) => {
    let ids = stationIds.filter((_, i) => i === 0 || mask[i]);
    if (ids.length < 2) ids = stationIds.slice(0, 2);
    return { id: `LN_G${k}`, nameEn: `Line ${k}`, nameJa: `線${k}`, stationIds: ids };
  });

  const services: Service[] = spec.services.map((s, idx) => {
    const line = lines[s.lineIdx] ?? lines[0]!;
    let called = line.stationIds.filter((_, i) => s.callMask[i]);
    if (called.length < 2) called = line.stationIds.slice(0, 2);
    let clock = s.start;
    const stops: StopTime[] = called.map((stationId, i) => {
      if (i > 0) clock += s.gaps[i] ?? 1;
      return { stationId, minutes: Math.min(clock, 1350), passThrough: s.passMask[i] === true };
    });
    return {
      id: `SVC_G${idx}`,
      lineId: line.id,
      direction: "Down",
      trainType: TRAIN_TYPES[s.trainIdx] ?? "Local",
      reservedSeatOnly: s.reserved,
      stops,
    };
  });

  const sameLineDefaultMinutes: Record<string, number> = {};
  const interLineMinutesByStation: Record<string, number> = {};
  stationIds.forEach((id, i) => {
    sameLineDefaultMinutes[id] = spec.sameLineMinutes[i] ?? 0;
    interLineMinutesByStation[id] = spec.interLineMinutes[i] ?? 0;
  });

  const rules: JrPassRule[] = RULE_TYPES.map((trainType, i) => {
    const r = spec.rules[i]!;
    return r.covered
      ? { trainType, covered: true }
      : { trainType, covered: false, surchargeJpy: r.surcharge };
  });

  return {
    stations,
    lines,
    services,
    transfers: { sameLineDefaultMinutes, interLineMinutesByStation },
    passRules: { rules },
  };
}

/** Raw request inputs, mapped onto a dataset's stations so origin differs from destination. */
export const rawRequestArb = fc.record({
  originIdx: fc.integer({ min: 0, max: 99 }),
  destOffset: fc.integer({ min: 0, max: 98 }),
  departureMinutes: fc.integer({ min: 360, max: 1350 }),
  transferPace: fc.constantFrom(...PACES),
  jrPassEnabled: fc.boolean(),
});

export interface RawRequest {
  originIdx: number;
  destOffset: number;
  departureMinutes: number;
  transferPace: TransferPace;
  jrPassEnabled: boolean;
}

export function requestFor(ds: Dataset, raw: RawRequest): PlanRequest {
  const n = ds.stations.length;
  const oi = raw.originIdx % n;
  const di = (oi + 1 + (raw.destOffset % (n - 1))) % n;
  return {
    originStationId: ds.stations[oi]!.id,
    destinationStationId: ds.stations[di]!.id,
    departureMinutes: raw.departureMinutes,
    transferPace: raw.transferPace,
    jrPassEnabled: raw.jrPassEnabled,
  };
}

// ---------------------------------------------------------------------------
// Independent oracle: relaxation to a fixed point over (station, arrival line)
// states. Each state keeps only its earliest arrival, which is exact because an
// earlier arrival at the same station on the same line never boards later.
// ---------------------------------------------------------------------------

interface OracleState {
  stationId: string;
  lineId: string | null;
  arrival: number;
}

/** Minutes needed between alighting on `fromLine` and boarding `toLine` at `station`. */
export function requiredTransfer(
  ds: Dataset,
  station: string,
  fromLine: string | null,
  toLine: string,
  pace: TransferPace
): number {
  if (fromLine === null) return 0;
  const base =
    fromLine === toLine
      ? ds.transfers.sameLineDefaultMinutes[station]!
      : ds.transfers.interLineMinutesByStation[station]!;
  return Math.ceil(base * pace);
}

/** Earliest arrival at the destination, or null when unreachable. */
export function oracleEarliestArrival(ds: Dataset, req: PlanRequest): number | null {
  const states = new Map<string, OracleState>();
  const put = (stationId: string, lineId: string | null, arrival: number): boolean => {
    const key = `${stationId}|${lineId ?? ""}`;
    const current = states.get(key);
    if (current && current.arrival <= arrival) return false;
    states.set(key, { stationId, lineId, arrival });
    return true;
  };
  put(req.originStationId, null, req.departureMinutes);

  let changed = true;
  while (changed) {
    changed = false;
    for (const svc of ds.services) {
      for (let i = 0; i < svc.stops.length; i++) {
        const board = svc.stops[i]!;
        if (board.passThrough) continue;
        const boardable = [...states.values()].some(
          (st) =>
            st.stationId === board.stationId &&
            board.minutes >=
              st.arrival + requiredTransfer(ds, st.stationId, st.lineId, svc.lineId, req.transferPace)
        );
        if (!boardable) continue;
        for (let j = i + 1; j < svc.stops.length; j++) {
          const alight = svc.stops[j]!;
          if (alight.passThrough) continue;
          if (put(alight.stationId, svc.lineId, alight.minutes)) changed = true;
        }
      }
    }
  }

  let best: number | null = null;
  for (const st of states.values()) {
    if (st.stationId === req.destinationStationId && (best === null || st.arrival < best)) {
      best = st.arrival;
    }
  }
  return best;
}

/** Checks that every leg is a real service segment and the transfers respect pace. */
export function expectValidLegs(ds: Dataset, req: PlanRequest, legs: Leg[]): void {
  expect(legs.length).toBeGreaterThan(0);
  expect(legs[0]!.boardStationId).toBe(req.originStationId);
  expect(legs[legs.length - 1]!.alightStationId).toBe(req.destinationStationId);

  let prev: Leg | null = null;
  for (const leg of legs) {
    const svc = ds.services.find((s) => s.id === leg.serviceId);
    expect(svc, `service ${leg.serviceId} exists`).toBeDefined();
    if (!svc) return;
    expect(leg.lineId).toBe(svc.lineId);

    const boardIdx = svc.stops.findIndex((s) => s.stationId === leg.boardStationId && !s.passThrough);
    const alightIdx = svc.stops.findIndex((s) => s.stationId === leg.alightStationId && !s.passThrough);
    expect(boardIdx).toBeGreaterThanOrEqual(0);
    expect(alightIdx).toBeGreaterThan(boardIdx);
    expect(svc.stops[boardIdx]!.minutes).toBe(leg.boardMinutes);
    expect(svc.stops[alightIdx]!.minutes).toBe(leg.alightMinutes);

    if (prev) {
      expect(prev.alightStationId).toBe(leg.boardStationId);
      const need = requiredTransfer(ds, prev.alightStationId, prev.lineId, leg.lineId, req.transferPace);
      expect(leg.boardMinutes).toBeGreaterThanOrEqual(prev.alightMinutes + need);
    } else {
      expect(leg.boardMinutes).toBeGreaterThanOrEqual(req.departureMinutes);
    }
    prev = leg;
  }
}

import type {
  Dataset,
  PlanRequest,
  PlanResult,
  Leg,
  TransferPace,
} from "./types";
import { applyTransferPace } from "./time";

export type { PlanRequest, PlanResult, TransferPace } from "./types";

/**
 * Validates that an unknown value is a valid TransferPace (0.8, 1.0, or 1.5).
 * Returns true iff the value is exactly one of the three allowed numbers.
 */
export function validateTransferPace(pace: unknown): pace is TransferPace {
  return pace === 0.8 || pace === 1.0 || pace === 1.5;
}

interface SearchState {
  stationId: string;
  arrivalMinutes: number;
  arrivedViaServiceId?: string;
  arrivedViaLineId?: string;
  boardMinutes?: number;
  boardStationId?: string;
  predecessor?: SearchState;
  legCount: number;
  serviceChain: string[];
}

/**
 * Earliest-arrival search over the timetable graph.
 *
 * Never boards or alights at stops where `passThrough === true`.
 * Respects `request.departureMinutes` for the first leg, and applies
 * transfer pace scaling to minimum transfer times for subsequent legs.
 *
 * Tie-breaking order (deterministic):
 * 1. Earliest arrival
 * 2. Fewest legs
 * 3. Lexicographical serviceId chain
 */
export function plan(dataset: Dataset, request: PlanRequest): PlanResult {
  const { originStationId, destinationStationId, departureMinutes, transferPace } = request;

  if (!validateTransferPace(transferPace)) {
    return {
      kind: "error",
      message: `Invalid transfer pace: ${transferPace}. Must be 0.8, 1.0, or 1.5.`,
    };
  }

  if (originStationId === destinationStationId) {
    return { kind: "same-station" };
  }

  // Lookup maps for potential future use
  // const stationMap = new Map<string, Station>(dataset.stations.map((s) => [s.id, s]));
  // const lineMap = new Map<string, Line>(dataset.lines.map((l) => [l.id, l]));

  // Priority queue: earliest arrival first
  const queue: SearchState[] = [];
  const best = new Map<string, SearchState[]>();

  // Initial state: waiting at origin station
  const startState: SearchState = {
    stationId: originStationId,
    arrivalMinutes: departureMinutes,
    legCount: 0,
    serviceChain: [],
  };
  queue.push(startState);
  best.set(originStationId, [startState]);

  while (queue.length > 0) {
    // Simple linear scan for earliest arrival (dataset small enough)
    queue.sort((a, b) => {
      if (a.arrivalMinutes !== b.arrivalMinutes) return a.arrivalMinutes - b.arrivalMinutes;
      if (a.legCount !== b.legCount) return a.legCount - b.legCount;
      // Compare service chains lexicographically
      return compareServiceChains(a.serviceChain, b.serviceChain);
    });
    
    const current = queue.shift()!;

    if (current.stationId === destinationStationId) {
      // Reconstruct itinerary
      const legs = reconstructLegs(current, dataset);
      return {
        kind: "itinerary",
        itinerary: {
          legs,
          totalSurcharge: 0, // Will be decorated by jrPass.ts
        },
      };
    }

    // For all services that stop at this station (not pass-through)
    for (const service of dataset.services) {
      // Find this station in the service's stops
      const stopIndex = service.stops.findIndex(
        stop => stop.stationId === current.stationId && !stop.passThrough
      );
      if (stopIndex === -1) continue;

      const boardStop = service.stops[stopIndex];
      if (!boardStop) continue;
      
      // Calculate earliest possible boarding time considering transfer
      let earliestBoardTime = current.arrivalMinutes;
      if (current.arrivedViaLineId) {
        // Need transfer time
        const requiredTransfer = getRequiredTransferMinutes(
          dataset,
          current.stationId,
          current.arrivedViaLineId || undefined,
          service.lineId
        );
        const pacedTransfer = applyTransferPace(requiredTransfer, transferPace);
        earliestBoardTime = current.arrivalMinutes + pacedTransfer;
      }
      
      // Can we board this service?
      if (boardStop.minutes < earliestBoardTime) continue;
      
      // Find alighting stops (not pass-through) after boarding
      for (let alightIdx = stopIndex + 1; alightIdx < service.stops.length; alightIdx++) {
        const alightStop = service.stops[alightIdx];
        if (!alightStop || alightStop.passThrough) continue;
        
        const newArrival = alightStop.minutes;
        const newServiceChain = [...current.serviceChain, service.id];
        
        // Check if this state is dominated by existing best states
        const existingBest = best.get(alightStop.stationId) || [];
        let dominated = false;
        
        for (const state of existingBest) {
          if (
            state.arrivalMinutes <= newArrival &&
            state.legCount <= current.legCount + 1 &&
            (state.arrivalMinutes < newArrival || 
             state.legCount < current.legCount + 1 ||
             compareServiceChains(state.serviceChain, newServiceChain) <= 0)
          ) {
            dominated = true;
            break;
          }
        }
        
        if (dominated) continue;
        
        const newState: SearchState = {
          stationId: alightStop.stationId,
          arrivalMinutes: newArrival,
          arrivedViaServiceId: service.id,
          arrivedViaLineId: service.lineId,
          boardMinutes: boardStop.minutes,
          boardStationId: current.stationId,
          predecessor: current,
          legCount: current.legCount + 1,
          serviceChain: newServiceChain,
        };
        
        // Remove any existing states that are dominated by this new one
        const filtered = existingBest.filter(state => {
          return !(
            newArrival <= state.arrivalMinutes &&
            current.legCount + 1 <= state.legCount &&
            (newArrival < state.arrivalMinutes ||
             current.legCount + 1 < state.legCount ||
             compareServiceChains(newServiceChain, state.serviceChain) <= 0)
          );
        });
        
        filtered.push(newState);
        best.set(alightStop.stationId, filtered);
        queue.push(newState);
      }
    }
  }

  // No route found
  return { kind: "no-route" };
}

/**
 * Earliest-arrival search restricted to JR‑Pass‑covered Services only.
 * Same algorithm as `plan`, but filters out services whose train type is not covered.
 */
export function planCoveredOnly(dataset: Dataset, request: PlanRequest): PlanResult {
  // Build a filtered dataset with only covered services
  const coveredTrainTypes = new Set(
    dataset.passRules.rules.filter((rule) => rule.covered).map((rule) => rule.trainType)
  );

  const coveredServices = dataset.services.filter((service) =>
    coveredTrainTypes.has(service.trainType)
  );

  const filteredDataset: Dataset = {
    ...dataset,
    services: coveredServices,
  };

  return plan(filteredDataset, request);
}

function reconstructLegs(finalState: SearchState, dataset: Dataset): Leg[] {
  const legs: Leg[] = [];
  let state: SearchState | undefined = finalState;

  // Walk backwards from destination to origin
  while (state && state.arrivedViaServiceId && state.boardStationId && state.boardMinutes !== undefined) {
    const service = dataset.services.find((s) => s.id === state!.arrivedViaServiceId);
    if (!service) break;

    legs.unshift({
      serviceId: service.id,
      lineId: service.lineId,
      trainType: service.trainType,
      boardStationId: state.boardStationId,
      alightStationId: state.stationId,
      boardMinutes: state.boardMinutes,
      alightMinutes: state.arrivalMinutes,
    });

    state = state.predecessor;
  }

  return legs;
}

// Helper to get required transfer minutes between two services at a station
function getRequiredTransferMinutes(
  dataset: Dataset,
  stationId: string,
  fromLineId: string | undefined,
  toLineId: string
): number {
  const { transfers } = dataset;
  const sameLine = fromLineId && fromLineId === toLineId;

  if (sameLine) {
    return transfers.sameLineDefaultMinutes[stationId] ?? 4; // default fallback
  } else {
    return transfers.interLineMinutesByStation[stationId] ?? 8; // default fallback
  }
}

// Compare two service chains lexicographically
function compareServiceChains(a: string[], b: string[]): number {
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    const aVal = a[i];
    const bVal = b[i];
    if (aVal !== undefined && bVal !== undefined && aVal !== bVal) {
      return aVal.localeCompare(bVal);
    }
  }
  return a.length - b.length;
}
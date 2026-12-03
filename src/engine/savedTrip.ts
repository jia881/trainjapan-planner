import type { Dataset, SavedTrip, TransferPace } from "./types";

/**
 * Serializes a single SavedTrip to a JSON string.
 * Intended for storage in localStorage.
 */
export function serializeSavedTrip(trip: SavedTrip): string {
  return JSON.stringify(trip);
}

/**
 * Serializes an array of SavedTrips to a JSON string.
 * Intended for storage in localStorage.
 */
export function serializeSavedTrips(trips: SavedTrip[]): string {
  return JSON.stringify(trips);
}

/**
 * Parses saved trips from localStorage, validating against the current Dataset.
 *
 * Returns:
 * - `trips`: Valid SavedTrip[] that reference known Stations
 * - `reset`: true if the raw data was unparsable or failed schema validation
 * - `skipped`: trip ids that were skipped due to referencing unknown Stations
 */
export function parseSavedTrips(
  raw: string | null,
  dataset: Dataset
): { trips: SavedTrip[]; reset: boolean; skipped: string[] } {
  // Handle null/empty input
  if (!raw || raw.trim() === "") {
    return { trips: [], reset: false, skipped: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Corrupt JSON
    return { trips: [], reset: true, skipped: [] };
  }

  // Accept either a single serialized SavedTrip or an array of them.
  let candidates: unknown[];
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed !== null && typeof parsed === "object") {
    candidates = [parsed];
  } else {
    // Non-object, non-array values (numbers, strings, booleans, null) are invalid
    return { trips: [], reset: true, skipped: [] };
  }

  const stationIds = new Set(dataset.stations.map((s) => s.id));
  const validTrips: SavedTrip[] = [];
  const skippedIds: string[] = [];

  for (const item of candidates) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      if (!Array.isArray(parsed)) {
        return { trips: [], reset: true, skipped: [] };
      }
      continue;
    }
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      typeof obj.originStationId !== "string" ||
      typeof obj.destinationStationId !== "string" ||
      typeof obj.departureMinutes !== "number" ||
      !isValidTransferPace(obj.transferPace) ||
      typeof obj.jrPassEnabled !== "boolean" ||
      typeof obj.savedAtMinutes !== "number"
    ) {
      if (!Array.isArray(parsed)) {
        return { trips: [], reset: true, skipped: [] };
      }
      continue;
    }

    // Check station references
    if (
      !stationIds.has(obj.originStationId) ||
      !stationIds.has(obj.destinationStationId)
    ) {
      skippedIds.push(obj.id);
      continue;
    }

    // Validate minutes range
    if (
      !Number.isInteger(obj.departureMinutes) ||
      obj.departureMinutes < 0 ||
      obj.departureMinutes >= 1440
    ) {
      continue;
    }

    // Validate savedAtMinutes is a reasonable timestamp
    if (
      !Number.isInteger(obj.savedAtMinutes) ||
      obj.savedAtMinutes < 0 ||
      obj.savedAtMinutes > Date.now() + 86400000 * 365
    ) {
      continue;
    }

    validTrips.push({
      id: obj.id,
      originStationId: obj.originStationId,
      destinationStationId: obj.destinationStationId,
      departureMinutes: obj.departureMinutes,
      transferPace: obj.transferPace,
      jrPassEnabled: obj.jrPassEnabled,
      savedAtMinutes: obj.savedAtMinutes,
    });
  }

  return {
    trips: validTrips,
    reset: false,
    skipped: skippedIds,
  };
}

// Helper to validate TransferPace
function isValidTransferPace(value: unknown): value is TransferPace {
  return value === 0.8 || value === 1.0 || value === 1.5;
}
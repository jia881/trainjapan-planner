// Offline trip sharing through the URL hash. Pure TypeScript: no React or DOM imports.
//
// Format: #plan=<origin>~<dest>~<depMin>~<pace>~<jrPass01>
// Example: #plan=STA_TOKYO~STA_HAKATA~440~1~1
//   depMin  integer minutes since 00:00, within the service window [360, 1350]
//   pace    "0.8", "1" (for 1.0), or "1.5"
//   jrPass01  "1" when the JR Pass is enabled, "0" when disabled
import type { Dataset, PlanRequest, TransferPace } from "./types";

const PREFIX = "#plan=";
const SEPARATOR = "~";
const SERVICE_START = 360;
const SERVICE_END = 1350;

const PACE_BY_TOKEN: ReadonlyMap<string, TransferPace> = new Map<string, TransferPace>([
  ["0.8", 0.8],
  ["1", 1.0],
  ["1.5", 1.5],
]);

/** Encodes a PlanRequest as a URL hash fragment. */
export function encodePlanHash(req: PlanRequest): string {
  const jr = req.jrPassEnabled ? "1" : "0";
  return [
    `${PREFIX}${req.originStationId}`,
    req.destinationStationId,
    String(req.departureMinutes),
    String(req.transferPace),
    jr,
  ].join(SEPARATOR);
}

/**
 * Decodes a `#plan=` hash into a PlanRequest. Returns null for any input that
 * does not match the format exactly, references an unknown Station, or holds a
 * departure time, pace, or JR Pass flag outside its allowed values.
 */
export function decodePlanHash(hash: string, dataset: Dataset): PlanRequest | null {
  if (typeof hash !== "string" || !hash.startsWith(PREFIX)) return null;

  const parts = hash.slice(PREFIX.length).split(SEPARATOR);
  if (parts.length !== 5) return null;

  const [origin, destination, depToken, paceToken, jrToken] = parts;
  if (origin === undefined || destination === undefined) return null;
  if (depToken === undefined || paceToken === undefined || jrToken === undefined) return null;

  const stationIds = new Set(dataset.stations.map((s) => s.id));
  if (!stationIds.has(origin) || !stationIds.has(destination)) return null;

  // Canonical integer form only: rejects "0440", "+440", "440.0", and similar.
  if (!/^\d+$/.test(depToken)) return null;
  const departureMinutes = Number(depToken);
  if (String(departureMinutes) !== depToken) return null;
  if (departureMinutes < SERVICE_START || departureMinutes > SERVICE_END) return null;

  const transferPace = PACE_BY_TOKEN.get(paceToken);
  if (transferPace === undefined) return null;

  let jrPassEnabled: boolean;
  if (jrToken === "1") jrPassEnabled = true;
  else if (jrToken === "0") jrPassEnabled = false;
  else return null;

  return {
    originStationId: origin,
    destinationStationId: destination,
    departureMinutes,
    transferPace,
    jrPassEnabled,
  };
}

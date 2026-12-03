// Minute arithmetic for the engine. Pure TypeScript, no Date or timezone use.
import type { Minutes, TransferPace } from "./types";

export type { Minutes, TransferPace } from "./types";

/** Minutes in one day; valid Minutes values lie in [0, MINUTES_PER_DAY). */
export const MINUTES_PER_DAY = 1440;
/** Service window start, 06:00. */
export const SERVICE_START_MINUTES: Minutes = 360;
/** Service window end, 22:30. */
export const SERVICE_END_MINUTES: Minutes = 1350;

/**
 * Scale a minimum transfer time by the transfer pace and round up to the
 * next whole minute (Requirement 7.2).
 */
export function applyTransferPace(baseMinutes: Minutes, pace: TransferPace): Minutes {
  if (!Number.isInteger(baseMinutes) || baseMinutes < 0) {
    throw new RangeError(`baseMinutes must be a non-negative integer, got ${baseMinutes}`);
  }
  return Math.ceil(baseMinutes * pace);
}

/** Format integer minutes since 00:00 as "HH:MM". Display only. */
export function formatHHMM(minutes: Minutes): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= MINUTES_PER_DAY) {
    throw new RangeError(`minutes must be an integer in [0, ${MINUTES_PER_DAY}), got ${minutes}`);
  }
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

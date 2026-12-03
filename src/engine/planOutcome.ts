import type {
  Dataset,
  Itinerary,
  PlanRequest,
  StationMasterNote,
} from "./types";
import { plan, planCoveredOnly } from "./router";
import { decorateWithPassInfo } from "./jrPass";
import { generateNotes } from "./clerkNotes";

/** One displayable result of a plan request, with JR Pass decoration and clerk notes applied. */
export type PlanView =
  | { kind: "same-station" }
  | { kind: "no-route" }
  | { kind: "error"; message: string }
  | { kind: "itinerary"; itinerary: Itinerary; notes: StationMasterNote[] };

export interface PlanOutcome {
  request: PlanRequest;
  /** Earliest-arrival result. */
  primary: PlanView;
  /**
   * Covered-only alternative. `null` when not applicable (JR Pass disabled, no route,
   * or the fastest route has no surcharge). `{ kind: "no-route" }` means no pass-covered
   * alternative exists (Requirement 8.6).
   */
  alternative: PlanView | null;
}

function toView(
  dataset: Dataset,
  request: PlanRequest,
  result: ReturnType<typeof plan>
): PlanView {
  if (result.kind !== "itinerary") return result;
  const itinerary = decorateWithPassInfo(dataset, result.itinerary, request.jrPassEnabled);
  const notes = generateNotes(dataset, itinerary, request.jrPassEnabled, request.transferPace);
  return { kind: "itinerary", itinerary, notes };
}

/**
 * Runs the full plan pipeline: route, JR Pass decoration, clerk notes, and the
 * covered-only alternative when the fastest route carries a surcharge.
 * Pure: depends only on its arguments.
 */
export function buildPlanOutcome(dataset: Dataset, request: PlanRequest): PlanOutcome {
  const primary = toView(dataset, request, plan(dataset, request));

  let alternative: PlanView | null = null;
  if (
    request.jrPassEnabled &&
    primary.kind === "itinerary" &&
    primary.itinerary.totalSurcharge > 0
  ) {
    alternative = toView(dataset, request, planCoveredOnly(dataset, request));
  }

  return { request, primary, alternative };
}

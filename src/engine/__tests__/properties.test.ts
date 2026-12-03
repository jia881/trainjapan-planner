import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { DATASET } from "../../data/dataset";
import { plan } from "../router";
import { decorateWithPassInfo } from "../jrPass";
import { serializeSavedTrip, parseSavedTrips } from "../savedTrip";
import { encodePlanHash, decodePlanHash } from "../shareHash";
import {
  datasetSpecArb,
  buildDataset,
  rawRequestArb,
  requestFor,
  oracleEarliestArrival,
  expectValidLegs,
  PACES,
} from "./generators";
import type { Dataset, PlanRequest, SavedTrip } from "../types";

// Property tests (no duplicate generators—all imported from generators.ts)

const RUNS = { numRuns: 100 };

describe("Engine property tests", () => {
  // Feature: jikokuhyo-offline-planner, Property 1: Earliest-arrival search returns a valid, optimal itinerary
  it("plan() matches the oracle's earliest arrival and reachability", () => {
    fc.assert(
      fc.property(datasetSpecArb, rawRequestArb, (spec, raw) => {
        const ds = buildDataset(spec);
        const req = requestFor(ds, raw);
        const result = plan(ds, req);
        const expected = oracleEarliestArrival(ds, req);

        if (expected === null) {
          expect(result.kind).toBe("no-route");
          return;
        }
        expect(result.kind).toBe("itinerary");
        if (result.kind !== "itinerary") return;
        expect(result.itinerary.legs[result.itinerary.legs.length - 1]!.alightMinutes).toBe(expected);
        expectValidLegs(ds, req, result.itinerary.legs);
      }),
      RUNS
    );
  });

  // Feature: jikokuhyo-offline-planner, Property 3: Routing is deterministic
  it("plan() returns deeply equal results on repeated calls", () => {
    fc.assert(
      fc.property(datasetSpecArb, rawRequestArb, (spec, raw) => {
        const ds = buildDataset(spec);
        const req = requestFor(ds, raw);
        expect(plan(ds, req)).toEqual(plan(ds, req));
      }),
      RUNS
    );
  });

  // Feature: jikokuhyo-offline-planner, Property 6: Transfer pace is monotonic in arrival time
  it("arrival(0.8) <= arrival(1.0) <= arrival(1.5), with no-route as Infinity", () => {
    const arrivalOf = (ds: Dataset, req: PlanRequest): number => {
      const result = plan(ds, req);
      if (result.kind !== "itinerary") return Infinity;
      return result.itinerary.legs[result.itinerary.legs.length - 1]!.alightMinutes;
    };
    fc.assert(
      fc.property(datasetSpecArb, rawRequestArb, (spec, raw) => {
        const ds = buildDataset(spec);
        const base = requestFor(ds, raw);
        const slow = arrivalOf(ds, { ...base, transferPace: 0.8 });
        const normal = arrivalOf(ds, { ...base, transferPace: 1.0 });
        const tight = arrivalOf(ds, { ...base, transferPace: 1.5 });
        expect(slow).toBeLessThanOrEqual(normal);
        expect(normal).toBeLessThanOrEqual(tight);
      }),
      RUNS
    );
  });

  // Feature: jikokuhyo-offline-planner, Property 7: JR Pass coverage and surcharge decoration matches the rules table
  // Feature: jikokuhyo-offline-planner, Property 8: Total surcharge equals the sum of leg surcharges
  it("decorates each leg from the rules table and sums leg surcharges", () => {
    fc.assert(
      fc.property(datasetSpecArb, rawRequestArb, (spec, raw) => {
        const ds = buildDataset(spec);
        const req = { ...requestFor(ds, raw), jrPassEnabled: true };
        const result = plan(ds, req);
        if (result.kind !== "itinerary") return;

        const decorated = decorateWithPassInfo(ds, result.itinerary, true);
        for (const leg of decorated.legs) {
          const rule = ds.passRules.rules.find((r) => r.trainType === leg.trainType);
          const expectedCovered = rule ? rule.covered : false;
          const expectedSurcharge = rule && !rule.covered ? (rule.surchargeJpy ?? 0) : 0;
          expect(leg.covered).toBe(expectedCovered);
          expect(leg.surcharge).toBe(expectedSurcharge);
        }
        const summed = decorated.legs.reduce((acc, leg) => acc + (leg.surcharge ?? 0), 0);
        expect(decorated.totalSurcharge).toBe(summed);
      }),
      RUNS
    );
  });

  // Feature: jikokuhyo-offline-planner, Property 14: Saved Trip serialization round-trips
  // Plus shareHash round trip: decodePlanHash(encodePlanHash(req)) returns the same request.
  it("round-trips SavedTrips through JSON and PlanRequests through the URL hash", () => {
    const stationIds = DATASET.stations.map((s) => s.id);
    const stationArb = fc.constantFrom(...stationIds);

    const savedTripArb: fc.Arbitrary<SavedTrip> = fc.record({
      id: fc.string({ minLength: 1, maxLength: 24 }),
      originStationId: stationArb,
      destinationStationId: stationArb,
      departureMinutes: fc.integer({ min: 0, max: 1439 }),
      transferPace: fc.constantFrom(...PACES),
      jrPassEnabled: fc.boolean(),
      savedAtMinutes: fc.integer({ min: 0, max: 1_800_000_000_000 }),
    });

    const hashRequestArb: fc.Arbitrary<PlanRequest> = fc.record({
      originStationId: stationArb,
      destinationStationId: stationArb,
      departureMinutes: fc.integer({ min: 360, max: 1350 }),
      transferPace: fc.constantFrom(...PACES),
      jrPassEnabled: fc.boolean(),
    });

    fc.assert(
      fc.property(savedTripArb, hashRequestArb, (trip, req) => {
        expect(parseSavedTrips(serializeSavedTrip(trip), DATASET)).toEqual({
          trips: [trip],
          reset: false,
          skipped: [],
        });
        expect(decodePlanHash(encodePlanHash(req), DATASET)).toEqual(req);
      }),
      RUNS
    );
  });
});

describe("decodePlanHash rejects malformed input", () => {
  const valid = "#plan=STA_TOKYO~STA_HAKATA~440~1~1";

  it("accepts the documented example", () => {
    expect(decodePlanHash(valid, DATASET)).toEqual({
      originStationId: "STA_TOKYO",
      destinationStationId: "STA_HAKATA",
      departureMinutes: 440,
      transferPace: 1.0,
      jrPassEnabled: true,
    });
  });

  it.each([
    ["wrong prefix", "#trip=STA_TOKYO~STA_HAKATA~440~1~1"],
    ["missing field", "#plan=STA_TOKYO~STA_HAKATA~440~1"],
    ["extra field", "#plan=STA_TOKYO~STA_HAKATA~440~1~1~0"],
    ["unknown origin", "#plan=STA_NOWHERE~STA_HAKATA~440~1~1"],
    ["unknown destination", "#plan=STA_TOKYO~STA_NOWHERE~440~1~1"],
    ["departure before window", "#plan=STA_TOKYO~STA_HAKATA~359~1~1"],
    ["departure after window", "#plan=STA_TOKYO~STA_HAKATA~1351~1~1"],
    ["non-canonical departure", "#plan=STA_TOKYO~STA_HAKATA~0440~1~1"],
    ["fractional departure", "#plan=STA_TOKYO~STA_HAKATA~440.5~1~1"],
    ["pace not allowed", "#plan=STA_TOKYO~STA_HAKATA~440~1.2~1"],
    ["pace in other format", "#plan=STA_TOKYO~STA_HAKATA~440~1.0~1"],
    ["jr flag not 0/1", "#plan=STA_TOKYO~STA_HAKATA~440~1~yes"],
    ["empty string", ""],
  ])("returns null for %s", (_label, hash) => {
    expect(decodePlanHash(hash, DATASET)).toBeNull();
  });
});

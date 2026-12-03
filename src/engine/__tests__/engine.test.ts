import { describe, it, expect } from "vitest";
import { DATASET, PRESET_DEMOS } from "../../data/dataset";
import {
  plan,
  planCoveredOnly,
  validateTransferPace,
} from "../router";
import { decorateWithPassInfo } from "../jrPass";
import { generateNotes } from "../clerkNotes";
import {
  serializeSavedTrip,
  serializeSavedTrips,
  parseSavedTrips,
} from "../savedTrip";
import type { PlanRequest, SavedTrip } from "../types";

describe("Engine Layer Unit Tests", () => {
  describe("PRESET_DEMOS validation", () => {
    it("should have 3 preset demos", () => {
      expect(PRESET_DEMOS).toHaveLength(3);
    });

    it("each preset should reference valid stations", () => {
      for (const preset of PRESET_DEMOS) {
        const originExists = DATASET.stations.some((s) => s.id === preset.originStationId);
        const destExists = DATASET.stations.some((s) => s.id === preset.destinationStationId);
        expect(originExists, `Origin ${preset.originStationId} should exist`).toBe(true);
        expect(destExists, `Destination ${preset.destinationStationId} should exist`).toBe(true);
      }
    });

    it("each preset should have departure within service window", () => {
      for (const preset of PRESET_DEMOS) {
        expect(preset.departureMinutes).toBeGreaterThanOrEqual(360); // 06:00
        expect(preset.departureMinutes).toBeLessThanOrEqual(1350); // 22:30
      }
    });
  });

  describe("router.ts", () => {
    describe("validateTransferPace", () => {
      it("accepts valid paces", () => {
        expect(validateTransferPace(0.8)).toBe(true);
        expect(validateTransferPace(1.0)).toBe(true);
        expect(validateTransferPace(1.5)).toBe(true);
      });

      it("rejects invalid paces", () => {
        expect(validateTransferPace(0.5)).toBe(false);
        expect(validateTransferPace(1.2)).toBe(false);
        expect(validateTransferPace(2.0)).toBe(false);
        expect(validateTransferPace("1.0")).toBe(false);
        expect(validateTransferPace(null)).toBe(false);
        expect(validateTransferPace(undefined)).toBe(false);
      });
    });

    describe("plan", () => {
      it("returns same-station for identical origin/destination", () => {
        const request: PlanRequest = {
          originStationId: "STA_TOKYO",
          destinationStationId: "STA_TOKYO",
          departureMinutes: 400,
          transferPace: 1.0,
          jrPassEnabled: false,
        };
        const result = plan(DATASET, request);
        expect(result.kind).toBe("same-station");
      });

      it("returns error for invalid transfer pace", () => {
        const request = {
          originStationId: "STA_TOKYO",
          destinationStationId: "STA_NAGOYA",
          departureMinutes: 400,
          transferPace: 2.0 as any, // Invalid - using any to bypass type check
          jrPassEnabled: false,
        };
        const result = plan(DATASET, request);
        expect(result.kind).toBe("error");
        if (result.kind === "error") {
          expect(result.message).toContain("Invalid transfer pace");
        }
      });

      it("returns no-route for departure after last service", () => {
        const request: PlanRequest = {
          originStationId: "STA_TOKYO",
          destinationStationId: "STA_NAGOYA",
          departureMinutes: 1350, // 22:30 - after most services
          transferPace: 1.0,
          jrPassEnabled: false,
        };
        const result = plan(DATASET, request);
        expect(result.kind).toBe("no-route");
      });

      describe("Preset Demo 1: Narita Airport → Kanazawa", () => {
        const preset = PRESET_DEMOS[0];
        if (!preset) throw new Error("Preset demo not found");
        
        const request: PlanRequest = {
          originStationId: preset.originStationId,
          destinationStationId: preset.destinationStationId,
          departureMinutes: preset.departureMinutes,
          transferPace: preset.transferPace,
          jrPassEnabled: preset.jrPassEnabled,
        };

        it("should find a route", () => {
          const result = plan(DATASET, request);
          expect(result.kind).toBe("itinerary");
          if (result.kind === "itinerary") {
            expect(result.itinerary.legs.length).toBeGreaterThan(0);
            // Should arrive at Kanazawa
            const lastLeg = result.itinerary.legs[result.itinerary.legs.length - 1];
            expect(lastLeg?.alightStationId).toBe("STA_KANAZAWA");
          }
        });
      });

      describe("Preset Demo 2: Tokyo → Hakata (JR Pass enabled)", () => {
        const preset = PRESET_DEMOS[1];
        if (!preset) throw new Error("Preset demo not found");
        
        const request: PlanRequest = {
          originStationId: preset.originStationId,
          destinationStationId: preset.destinationStationId,
          departureMinutes: preset.departureMinutes,
          transferPace: preset.transferPace,
          jrPassEnabled: preset.jrPassEnabled,
        };

        it("should find a route with Nozomi (surcharge)", () => {
          const result = plan(DATASET, request);
          expect(result.kind).toBe("itinerary");
          if (result.kind === "itinerary") {
            expect(result.itinerary.legs.length).toBeGreaterThan(0);
            // Check if it includes Nozomi (which has surcharge)
            const hasNozomi = result.itinerary.legs.some((leg) => leg.trainType === "Nozomi");
            expect(hasNozomi).toBe(true);
          }
        });
      });

      describe("Preset Demo 3: Shin-Osaka → Kanazawa (Tsuruga transfer)", () => {
        const preset = PRESET_DEMOS[2];
        if (!preset) throw new Error("Preset demo not found");
        
        const request: PlanRequest = {
          originStationId: preset.originStationId,
          destinationStationId: preset.destinationStationId,
          departureMinutes: preset.departureMinutes,
          transferPace: preset.transferPace,
          jrPassEnabled: preset.jrPassEnabled,
        };

        it("should find a route with transfer at Tsuruga", () => {
          const result = plan(DATASET, request);
          expect(result.kind).toBe("itinerary");
          if (result.kind === "itinerary") {
            expect(result.itinerary.legs.length).toBeGreaterThan(1); // Should have multiple legs
            // Should pass through Tsuruga
            const passesThroughTsuruga = result.itinerary.legs.some(
              (leg) =>
                leg.boardStationId === "STA_TSURUGA" || leg.alightStationId === "STA_TSURUGA"
            );
            expect(passesThroughTsuruga).toBe(true);
          }
        });
      });
    });

    describe("planCoveredOnly", () => {
      it("should find covered-only alternative for Tokyo → Hakata", () => {
        const request: PlanRequest = {
          originStationId: "STA_TOKYO",
          destinationStationId: "STA_HAKATA",
          departureMinutes: 440, // Same as preset demo 2
          transferPace: 1.0,
          jrPassEnabled: true,
        };

        const result = planCoveredOnly(DATASET, request);
        // Either finds a covered route or reports no-route
        if (result.kind === "itinerary") {
          // All legs should be covered
          const coveredResult = decorateWithPassInfo(DATASET, result.itinerary, true);
          const allCovered = coveredResult.legs.every((leg) => leg.covered === true);
          expect(allCovered).toBe(true);
        }
        // If no-route, that's also a valid outcome (no covered services available)
      });

      it("should reject Nozomi when JR Pass enabled", () => {
        const request: PlanRequest = {
          originStationId: "STA_TOKYO",
          destinationStationId: "STA_NAGOYA",
          departureMinutes: 440,
          transferPace: 1.0,
          jrPassEnabled: true,
        };

        const coveredResult = planCoveredOnly(DATASET, request);
        if (coveredResult.kind === "itinerary") {
          const decorated = decorateWithPassInfo(DATASET, coveredResult.itinerary, true);
          const hasNozomi = decorated.legs.some((leg) => leg.trainType === "Nozomi");
          expect(hasNozomi).toBe(false); // Nozomi should not appear in covered-only result
        }
      });
    });
  });

  describe("jrPass.ts", () => {
    describe("decorateWithPassInfo", () => {
      it("sets coverage and surcharge correctly for Nozomi", () => {
        // Create a simple itinerary with a Nozomi leg
        const itinerary = {
          legs: [
            {
              serviceId: "SVC_NOZOMI_TKD_DOWN_1",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Nozomi" as const,
              boardStationId: "STA_TOKYO",
              alightStationId: "STA_NAGOYA",
              boardMinutes: 380,
              alightMinutes: 480,
            },
          ],
          totalSurcharge: 0,
        };

        const decorated = decorateWithPassInfo(DATASET, itinerary, true);
        expect(decorated.legs[0]?.covered).toBe(false);
        expect(decorated.legs[0]?.surcharge).toBe(4900); // From jr-pass-rules.json
        expect(decorated.totalSurcharge).toBe(4900);
      });

      it("sets coverage correctly for Hikari", () => {
        const itinerary = {
          legs: [
            {
              serviceId: "SVC_HIKARI_TKD_DOWN_1",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Hikari" as const,
              boardStationId: "STA_TOKYO",
              alightStationId: "STA_NAGOYA",
              boardMinutes: 370,
              alightMinutes: 505,
            },
          ],
          totalSurcharge: 0,
        };

        const decorated = decorateWithPassInfo(DATASET, itinerary, true);
        expect(decorated.legs[0]?.covered).toBe(true);
        expect(decorated.legs[0]?.surcharge).toBe(0);
        expect(decorated.totalSurcharge).toBe(0);
      });

      it("clears coverage fields when JR Pass disabled", () => {
        const itinerary = {
          legs: [
            {
              serviceId: "SVC_NOZOMI_TKD_DOWN_1",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Nozomi" as const,
              boardStationId: "STA_TOKYO",
              alightStationId: "STA_NAGOYA",
              boardMinutes: 380,
              alightMinutes: 480,
              covered: false, // This should be removed
              surcharge: 4900, // This should be removed
            },
          ],
          totalSurcharge: 4900,
        };

        const decorated = decorateWithPassInfo(DATASET, itinerary, false);
        expect(decorated.legs[0]?.covered).toBeUndefined();
        expect(decorated.legs[0]?.surcharge).toBeUndefined();
        expect(decorated.totalSurcharge).toBe(0);
      });
    });
  });

  describe("clerkNotes.ts", () => {
    describe("generateNotes", () => {
      it("produces correct number of notes", () => {
        const itinerary = {
          legs: [
            {
              serviceId: "SVC_NOZOMI_TKD_DOWN_1",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Nozomi" as const,
              boardStationId: "STA_TOKYO",
              alightStationId: "STA_NAGOYA",
              boardMinutes: 380,
              alightMinutes: 480,
              covered: false,
              surcharge: 4900,
            },
            {
              serviceId: "SVC_HIKARI_TKD_DOWN_2",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Hikari" as const,
              boardStationId: "STA_NAGOYA",
              alightStationId: "STA_SHIN_OSAKA",
              boardMinutes: 500,
              alightMinutes: 600,
              covered: true,
              surcharge: 0,
            },
          ],
          totalSurcharge: 4900,
        };

        const notes = generateNotes(DATASET, itinerary, true);
        // Should have 2 leg notes + 1 transfer note
        expect(notes).toHaveLength(3);

        const legNotes = notes.filter((n) => typeof n.legIndex === "number");
        const transferNotes = notes.filter((n) => n.legIndex === "transfer");

        expect(legNotes).toHaveLength(2);
        expect(transferNotes).toHaveLength(1);
      });

      it("includes bilingual station names", () => {
        const itinerary = {
          legs: [
            {
              serviceId: "SVC_NOZOMI_TKD_DOWN_1",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Nozomi" as const,
              boardStationId: "STA_TOKYO",
              alightStationId: "STA_NAGOYA",
              boardMinutes: 380,
              alightMinutes: 480,
              covered: false,
              surcharge: 4900,
            },
          ],
          totalSurcharge: 4900,
        };

        const notes = generateNotes(DATASET, itinerary, true);
        const noteText = notes[0]?.text;
        expect(noteText).toContain("Tokyo");
        expect(noteText).toContain("東京");
        expect(noteText).toContain("Nagoya");
        expect(noteText).toContain("名古屋");
      });

      it("discloses surcharge for non-covered legs", () => {
        const itinerary = {
          legs: [
            {
              serviceId: "SVC_NOZOMI_TKD_DOWN_1",
              lineId: "LN_TOKAIDO_SHINKANSEN",
              trainType: "Nozomi" as const,
              boardStationId: "STA_TOKYO",
              alightStationId: "STA_NAGOYA",
              boardMinutes: 380,
              alightMinutes: 480,
              covered: false,
              surcharge: 4900,
            },
          ],
          totalSurcharge: 4900,
        };

        const notes = generateNotes(DATASET, itinerary, true);
        const noteText = notes[0]?.text;
        expect(noteText).toContain("Not covered");
        expect(noteText).toContain("¥4,900");
      });
    });
  });

  describe("savedTrip.ts", () => {
    const sampleTrip: SavedTrip = {
      id: "test-123",
      originStationId: "STA_TOKYO",
      destinationStationId: "STA_NAGOYA",
      departureMinutes: 400,
      transferPace: 1.0,
      jrPassEnabled: true,
      savedAtMinutes: Date.now(),
    };

    describe("serializeSavedTrip / parseSavedTrips", () => {
      it("round-trips successfully", () => {
        const serialized = serializeSavedTrip(sampleTrip);
        const parsed = parseSavedTrips(serialized, DATASET);

        expect(parsed.reset).toBe(false);
        expect(parsed.skipped).toHaveLength(0);
        expect(parsed.trips).toHaveLength(1);
        expect(parsed.trips[0]).toEqual(sampleTrip);
      });

      it("handles multiple trips", () => {
        const trips: SavedTrip[] = [
          sampleTrip,
          {
            ...sampleTrip,
            id: "test-456",
            originStationId: "STA_KYOTO",
            destinationStationId: "STA_OSAKA",
          },
        ];

        const serialized = serializeSavedTrips(trips);
        const parsed = parseSavedTrips(serialized, DATASET);

        expect(parsed.reset).toBe(false);
        expect(parsed.skipped).toHaveLength(0);
        expect(parsed.trips).toHaveLength(2);
      });

      it("resets on corrupt JSON", () => {
        const parsed = parseSavedTrips("{ invalid json", DATASET);
        expect(parsed.reset).toBe(true);
        expect(parsed.trips).toHaveLength(0);
      });

      it("skips trips with unknown stations", () => {
        const tripWithUnknownStation: SavedTrip = {
          ...sampleTrip,
          id: "unknown-station",
          originStationId: "STA_UNKNOWN",
        };

        const serialized = serializeSavedTrip(tripWithUnknownStation);
        const parsed = parseSavedTrips(serialized, DATASET);

        expect(parsed.reset).toBe(false);
        expect(parsed.trips).toHaveLength(0);
        expect(parsed.skipped).toContain("unknown-station");
      });

      it("handles null input", () => {
        const parsed = parseSavedTrips(null, DATASET);
        expect(parsed.reset).toBe(false);
        expect(parsed.trips).toHaveLength(0);
      });
    });
  });
});
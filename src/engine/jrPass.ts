import type { Dataset, Itinerary, Leg, JrPassRule, TrainType } from "./types";

/**
 * Decorates an itinerary with JR Pass coverage and surcharge information.
 *
 * When JR Pass is enabled:
 * - Sets `covered` on each leg according to JR Pass rules
 * - Sets `surcharge` on each leg (0 if covered, surchargeJpy if not)
 * - Computes `totalSurcharge` as the sum of leg surcharges
 *
 * When JR Pass is disabled:
 * - Returns legs without `covered` or `surcharge` fields
 * - Sets `totalSurcharge: 0`
 */
export function decorateWithPassInfo(
  dataset: Dataset,
  itinerary: Itinerary,
  jrPassEnabled: boolean
): Itinerary {
  if (!jrPassEnabled) {
    // Return a clean copy without coverage fields
    const cleanLegs: Leg[] = itinerary.legs.map((leg) => {
      const { covered, surcharge, ...cleanLeg } = leg;
      return cleanLeg;
    });
    return {
      legs: cleanLegs,
      totalSurcharge: 0,
    };
  }

  // Build lookup map for train type rules
  const ruleMap = new Map<TrainType, JrPassRule>();
  for (const rule of dataset.passRules.rules) {
    ruleMap.set(rule.trainType, rule);
  }

  const decoratedLegs: Leg[] = [];
  let totalSurcharge = 0;

  for (const leg of itinerary.legs) {
    const rule = ruleMap.get(leg.trainType);
    
    if (!rule) {
      // No rule for this train type - treat as not covered with no surcharge
      decoratedLegs.push({
        ...leg,
        covered: false,
        surcharge: 0,
      });
      continue;
    }

    if (rule.covered) {
      decoratedLegs.push({
        ...leg,
        covered: true,
        surcharge: 0,
      });
    } else {
      const surcharge = rule.surchargeJpy ?? 0;
      decoratedLegs.push({
        ...leg,
        covered: false,
        surcharge,
      });
      totalSurcharge += surcharge;
    }
  }

  return {
    legs: decoratedLegs,
    totalSurcharge,
  };
}
import type {
  Dataset,
  Itinerary,
  StationMasterNote,
  Station,
  TransferPace,
} from "./types";
import { applyTransferPace } from "./time";

/**
 * Generates station-master notes for an itinerary.
 *
 * Produces:
 * - One note per leg (legIndex: i)
 * - One note per transfer between legs (legIndex: "transfer")
 *
 * Every station mentioned includes both English and Japanese names.
 * Non-covered legs when JR Pass is enabled disclose train type and surcharge.
 * Transfer notes state available minutes and mark tight connections (<3 min slack).
 */
export function generateNotes(
  dataset: Dataset,
  itinerary: Itinerary,
  jrPassEnabled: boolean,
  transferPace: TransferPace = 1.0
): StationMasterNote[] {
  const notes: StationMasterNote[] = [];
  const { legs } = itinerary;

  // Build station lookup map
  const stationMap = new Map<string, Station>();
  for (const station of dataset.stations) {
    stationMap.set(station.id, station);
  }

  // Generate notes for each leg
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    if (!leg) continue;
    
    const boardStation = stationMap.get(leg.boardStationId);
    const alightStation = stationMap.get(leg.alightStationId);

    if (!boardStation || !alightStation) {
      // Should not happen with valid data, but be defensive
      continue;
    }

    // Format station names bilingually
    const boardName = `${boardStation.nameEn} (${boardStation.nameJa})`;
    const alightName = `${alightStation.nameEn} (${alightStation.nameJa})`;

    let noteText = `Board ${leg.trainType} at ${boardName}, alight at ${alightName}.`;

    // Add surcharge disclosure for non-covered legs when JR Pass is enabled
    if (jrPassEnabled && leg.covered === false && leg.surcharge && leg.surcharge > 0) {
      const formattedSurcharge = formatCurrency(leg.surcharge);
      noteText += ` Not covered by JR Pass – surcharge ${formattedSurcharge}.`;
    }

    notes.push({
      legIndex: i,
      text: noteText,
    });
  }

  // Generate transfer notes between legs
  for (let i = 0; i < legs.length - 1; i++) {
    const currentLeg = legs[i];
    const nextLeg = legs[i + 1];
    
    if (!currentLeg || !nextLeg) continue;

    // Transfer happens at the alight station of current leg
    const transferStationId = currentLeg.alightStationId;
    const transferStation = stationMap.get(transferStationId);

    if (!transferStation) continue;

    const stationName = `${transferStation.nameEn} (${transferStation.nameJa})`;

    // Calculate available transfer time
    const availableMinutes = nextLeg.boardMinutes - currentLeg.alightMinutes;

    // Get required transfer minutes
    const requiredMinutes = getRequiredTransferMinutes(
      dataset,
      transferStationId,
      currentLeg.lineId,
      nextLeg.lineId
    );
    const pacedRequired = applyTransferPace(requiredMinutes, transferPace);

    // Check if tight connection
    const slack = availableMinutes - pacedRequired;
    const tightConnection = slack < 3;

    let noteText = `Transfer at ${stationName}: ${availableMinutes} min available`;
    if (tightConnection) {
      noteText += ` – tight connection (only ${slack} min slack).`;
    } else {
      noteText += `.`;
    }

    notes.push({
      legIndex: "transfer",
      text: noteText,
      tightConnection,
    });
  }

  return notes;
}

// Helper to get required transfer minutes between two services at a station
function getRequiredTransferMinutes(
  dataset: Dataset,
  stationId: string,
  fromLineId: string,
  toLineId: string
): number {
  const { transfers } = dataset;
  const sameLine = fromLineId === toLineId;

  if (sameLine) {
    return transfers.sameLineDefaultMinutes[stationId] ?? 4; // default fallback
  } else {
    return transfers.interLineMinutesByStation[stationId] ?? 8; // default fallback
  }
}

// Format JPY amount with comma separator
function formatCurrency(amount: number): string {
  return `¥${amount.toLocaleString("en-US")}`;
}
import stations from "./stations.json";
import lines from "./lines.json";
import services from "./services.json";
import transfers from "./transfers.json";
import jrPassRules from "./jr-pass-rules.json";
import type {
  Dataset,
  TransferPace,
} from "../engine/types";
import { Minutes } from "../engine/time";

/**
 * The complete Dataset used by the engine.
 * Imported as static JSON modules; bundled by Vite and cached by the Service Worker.
 */
export const DATASET: Dataset = {
  stations,
  lines,
  services: services as Dataset["services"], // Type assertion - validated by validate:timetables
  transfers,
  passRules: jrPassRules,
};

/**
 * Three curated realistic journeys verified against DATASET.
 * Used as Preset Demos in the UI (Requirement 11.1–11.5) and for engine unit tests.
 */
export const PRESET_DEMOS: {
  id: string;
  name: string;
  description: string;
  originStationId: string;
  destinationStationId: string;
  departureMinutes: Minutes;
  transferPace: TransferPace;
  jrPassEnabled: boolean;
}[] = [
  {
    id: "demo-narita-kanazawa",
    name: "Narita Airport → Kanazawa (via Hokuriku Shinkansen)",
    description:
      "A realistic JR Pass‑covered journey from Narita Airport Terminal 1 to Kanazawa via Tokyo station with a Shinkansen transfer, demonstrating coverage for Kagayaki and Hokuriku Shinkansen services. No surcharge expected.",
    originStationId: "STA_NARITA_AIRPORT_T1",
    destinationStationId: "STA_KANAZAWA",
    departureMinutes: 400, // 06:40 – within the service window
    transferPace: 1.0,
    jrPassEnabled: true,
  },
  {
    id: "demo-tokyo-hakata-nozomi",
    name: "Tokyo → Hakata (Nozomi surcharge vs Hikari/Sakura covered alternative)",
    description:
      "Direct Nozomi from Tokyo to Hakata incurs a ¥4,900 surcharge; the covered‑only alternative involves a transfer at Shin‑Osaka to Hikari or Sakura (if running on the same day). Demonstrates JR Pass restriction.",
    originStationId: "STA_TOKYO",
    destinationStationId: "STA_HAKATA",
    departureMinutes: 440, // 07:20 – catch the morning Nozomi
    transferPace: 1.0,
    jrPassEnabled: true,
  },
  {
    id: "demo-tight-tsuruga-transfer",
    name: "Shin-Osaka → Kanazawa via Thunderbird & Hokuriku Shinkansen (Tsuruga Transfer)",
    description:
      "Two-leg journey from Shin-Osaka to Kanazawa. Take the Thunderbird from Shin-Osaka to Tsuruga, then transfer to the Hakutaka on the Hokuriku Shinkansen to Kanazawa. The Tsuruga transfer is 15 minutes. The Thunderbird runs direct from Shin-Osaka, so there is no Kyoto transfer.",
    originStationId: "STA_SHIN_OSAKA",
    destinationStationId: "STA_KANAZAWA",
    departureMinutes: 400, // 06:40 — first Thunderbird from Shin-Osaka (06:45) → Tsuruga → Hakutaka
    transferPace: 1.0,
    jrPassEnabled: false,
  },
];

// Type‑guard helper for internal validation of the preset definitions
function assertPresetDemoValid(preset: (typeof PRESET_DEMOS)[0]) {
  const { originStationId, destinationStationId, departureMinutes } = preset;
  if (!stations.find((s) => s.id === originStationId)) {
    throw new Error(`Preset demo origin station ${originStationId} not found in stations.json`);
  }
  if (!stations.find((s) => s.id === destinationStationId)) {
    throw new Error(
      `Preset demo destination station ${destinationStationId} not found in stations.json`
    );
  }
  if (departureMinutes < 360 || departureMinutes > 1350) {
    throw new Error(
      `Preset demo departure ${departureMinutes} is outside the service window [360,1350]`
    );
  }
}

// Run validation on module load (build‑time check)
for (const preset of PRESET_DEMOS) {
  assertPresetDemoValid(preset);
}
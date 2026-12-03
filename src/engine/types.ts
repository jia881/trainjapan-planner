// Shared domain types for the TrainJapan Planner engine.
// Pure TypeScript: no React, DOM, or browser API dependencies (Requirement 6.8).

/** Integer minutes since 00:00. Domain [0, 1440); service window [360, 1350] (06:00–22:30). */
export type Minutes = number;

/** Allowed transfer pace multipliers (Requirement 7.1). 1.0 is the default. */
export type TransferPace = 0.8 | 1.0 | 1.5;

export interface Station {
  /** Unique, e.g. "STA_TOKYO". */
  id: string;
  nameEn: string;
  nameJa: string;
}

export type Direction = "Up" | "Down";

export interface Line {
  /** Unique, e.g. "LN_TOKAIDO_SHINKANSEN". */
  id: string;
  nameEn: string;
  nameJa: string;
  /** Ordered in the Down direction; Up is the reverse. */
  stationIds: string[];
}

export interface StopTime {
  stationId: string;
  /** Integer minutes since 00:00, non-decreasing along the Service. */
  minutes: Minutes;
  /** True when the Service passes the Station without stopping (レ). */
  passThrough?: boolean;
}

/** Curated train types; the named ones are required by the JR Pass rules. */
export type TrainType = "Nozomi" | "Hikari" | "Mizuho" | "Sakura" | (string & {});

export interface Service {
  /** Unique, e.g. "SVC_NOZOMI_1". */
  id: string;
  lineId: string;
  direction: Direction;
  trainType: TrainType;
  /** Drives the 指 column symbol. */
  reservedSeatOnly: boolean;
  /** Ordered consistently with Line.stationIds for `direction`. */
  stops: StopTime[];
}

export interface TransferMatrix {
  /** Same-line transfer default in whole minutes, keyed by stationId. */
  sameLineDefaultMinutes: Record<string, number>;
  /** Cross-line transfer minimum in whole minutes, keyed by stationId. */
  interLineMinutesByStation: Record<string, number>;
}

export interface JrPassRule {
  trainType: TrainType;
  covered: boolean;
  /** Required and > 0 when covered === false. */
  surchargeJpy?: number;
}

export interface JrPassRules {
  rules: JrPassRule[];
}

export interface Dataset {
  stations: Station[];
  lines: Line[];
  services: Service[];
  transfers: TransferMatrix;
  passRules: JrPassRules;
}

export interface Leg {
  serviceId: string;
  lineId: string;
  trainType: TrainType;
  boardStationId: string;
  alightStationId: string;
  boardMinutes: Minutes;
  alightMinutes: Minutes;
  /** Set only when JR Pass status is enabled. */
  covered?: boolean;
  /** JPY; set only when JR Pass status is enabled. */
  surcharge?: number;
}

export interface Itinerary {
  /** Empty when origin === destination. */
  legs: Leg[];
  /** 0 when JR Pass is disabled. */
  totalSurcharge: number;
}

export interface StationMasterNote {
  /** Which Leg or which transfer the note describes. */
  legIndex: number | "transfer";
  /** Includes Station nameEn + nameJa (Requirement 9.5). */
  text: string;
  /** True when slack is < 3 minutes above the required transfer time. */
  tightConnection?: boolean;
}

export interface SavedTrip {
  id: string;
  originStationId: string;
  destinationStationId: string;
  departureMinutes: Minutes;
  transferPace: TransferPace;
  jrPassEnabled: boolean;
  /** Epoch-ms timestamp of save; informational only. */
  savedAtMinutes: number;
}

export interface PlanRequest {
  originStationId: string;
  destinationStationId: string;
  departureMinutes: Minutes;
  transferPace: TransferPace;
  jrPassEnabled: boolean;
}

export type PlanResult =
  | { kind: "same-station" }
  | { kind: "no-route" }
  | { kind: "error"; message: string }
  | { kind: "itinerary"; itinerary: Itinerary };

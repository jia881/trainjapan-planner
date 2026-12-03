#!/usr/bin/env node
// Dataset validator for TrainJapan Planner (Requirement 5).
//
// Usage: node scripts/validate-timetables.mjs [dataDir]
//   dataDir defaults to src/data (resolved from the repository root).
//
// Checks the rules in Requirements 1-4 against stations.json, lines.json,
// services.json, transfers.json and jr-pass-rules.json. Reads local files
// only; makes no network requests (Requirement 5.4).
//
// Each violation is printed as "<file>: <record id>: <description>".
// Exit code 1 when any violation is found, 0 otherwise.

import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = resolve(SCRIPT_DIR, "..", "src", "data");

const FILES = {
  stations: "stations.json",
  lines: "lines.json",
  services: "services.json",
  transfers: "transfers.json",
  passRules: "jr-pass-rules.json",
};

const LINE_COUNT = 8;
const STATION_MIN = 30;
const STATION_MAX = 40;
const SERVICE_MIN = 90;
const SERVICE_MAX = 110;
/** Same-day service window 06:00-22:30 in minutes since 00:00. */
const WINDOW_START = 360;
const WINDOW_END = 1350;
const DIRECTIONS = ["Up", "Down"];
const NOT_COVERED_TYPES = ["Nozomi", "Mizuho"];
const COVERED_TYPES = ["Hikari", "Sakura"];
const REQUIRED_TYPES = ["Nozomi", "Hikari", "Mizuho", "Sakura"];

const FILE_LEVEL = "-";

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function isPositiveInt(v) {
  return Number.isInteger(v) && v > 0;
}

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function recordId(record, index) {
  return isPlainObject(record) && isNonEmptyString(record.id) ? record.id : `#${index}`;
}

/**
 * Validates a dataset directory.
 * @param {string} dataDir absolute or cwd-relative path to the data directory
 * @returns {{ file: string, id: string, message: string }[]} violations
 */
export function validateDataset(dataDir) {
  const dir = resolve(dataDir);
  const violations = [];
  const displayName = (file) =>
    relative(process.cwd(), resolve(dir, file)).split("\\").join("/") || file;
  const report = (file, id, message) => violations.push({ file: displayName(file), id, message });

  /** Loads a JSON file; returns undefined and reports a violation on failure. */
  function load(file) {
    let text;
    try {
      text = readFileSync(resolve(dir, file), "utf8");
    } catch (err) {
      report(file, FILE_LEVEL, err && err.code === "ENOENT" ? "file is missing" : `cannot read file (${err.message})`);
      return undefined;
    }
    try {
      return JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch (err) {
      report(file, FILE_LEVEL, `invalid JSON (${err.message})`);
      return undefined;
    }
  }

  // Requirement 1: stations
  const stationsRaw = load(FILES.stations);
  /** @type {Set<string> | undefined} */
  let stationIds;
  if (stationsRaw !== undefined) {
    if (!Array.isArray(stationsRaw)) {
      report(FILES.stations, FILE_LEVEL, "top-level value must be an array of stations");
    } else {
      stationIds = new Set();
      if (stationsRaw.length < STATION_MIN || stationsRaw.length > STATION_MAX) {
        report(FILES.stations, FILE_LEVEL, `expected ${STATION_MIN} to ${STATION_MAX} stations, found ${stationsRaw.length}`);
      }
      stationsRaw.forEach((s, i) => {
        const id = recordId(s, i);
        if (!isPlainObject(s)) return report(FILES.stations, id, "station must be an object");
        if (!isNonEmptyString(s.id)) report(FILES.stations, id, "missing or empty id");
        else if (stationIds.has(s.id)) report(FILES.stations, id, "duplicate station id");
        else stationIds.add(s.id);
        if (!isNonEmptyString(s.nameEn)) report(FILES.stations, id, "missing or empty nameEn");
        if (!isNonEmptyString(s.nameJa)) report(FILES.stations, id, "missing or empty nameJa");
      });
    }
  }

  // Requirement 1: lines
  const linesRaw = load(FILES.lines);
  /** @type {Map<string, string[]> | undefined} lineId -> Down-order station ids */
  let lineOrders;
  if (linesRaw !== undefined) {
    if (!Array.isArray(linesRaw)) {
      report(FILES.lines, FILE_LEVEL, "top-level value must be an array of lines");
    } else {
      lineOrders = new Map();
      if (linesRaw.length !== LINE_COUNT) {
        report(FILES.lines, FILE_LEVEL, `expected exactly ${LINE_COUNT} lines, found ${linesRaw.length}`);
      }
      linesRaw.forEach((l, i) => {
        const id = recordId(l, i);
        if (!isPlainObject(l)) return report(FILES.lines, id, "line must be an object");
        let validId = false;
        if (!isNonEmptyString(l.id)) report(FILES.lines, id, "missing or empty id");
        else if (lineOrders.has(l.id)) report(FILES.lines, id, "duplicate line id");
        else validId = true;
        if (!isNonEmptyString(l.nameEn)) report(FILES.lines, id, "missing or empty nameEn");
        if (!isNonEmptyString(l.nameJa)) report(FILES.lines, id, "missing or empty nameJa");
        if (!Array.isArray(l.stationIds) || l.stationIds.length < 2) {
          report(FILES.lines, id, "stationIds must be an array of at least 2 station ids");
          if (validId) lineOrders.set(l.id, []);
          return;
        }
        const seen = new Set();
        l.stationIds.forEach((sid, j) => {
          if (!isNonEmptyString(sid)) return report(FILES.lines, id, `stationIds[${j}] is not a station id`);
          if (seen.has(sid)) report(FILES.lines, id, `station "${sid}" listed more than once`);
          seen.add(sid);
          if (stationIds && !stationIds.has(sid)) report(FILES.lines, id, `references unknown station "${sid}"`);
        });
        if (validId) lineOrders.set(l.id, l.stationIds.filter(isNonEmptyString));
      });
    }
  }

  // Requirement 2: services
  const servicesRaw = load(FILES.services);
  /** @type {Set<string>} train types used by services */
  const usedTrainTypes = new Set();
  /** lineId -> Set of directions present */
  const directionsByLine = new Map();
  /** lineId -> stationId -> number of services that really stop there */
  const stopCountsByLine = new Map();
  let servicesValid = false;
  if (servicesRaw !== undefined) {
    if (!Array.isArray(servicesRaw)) {
      report(FILES.services, FILE_LEVEL, "top-level value must be an array of services");
    } else {
      servicesValid = true;
      if (servicesRaw.length < SERVICE_MIN || servicesRaw.length > SERVICE_MAX) {
        report(FILES.services, FILE_LEVEL, `expected ${SERVICE_MIN} to ${SERVICE_MAX} services, found ${servicesRaw.length}`);
      }
      const serviceIds = new Set();
      servicesRaw.forEach((svc, i) => {
        const id = recordId(svc, i);
        if (!isPlainObject(svc)) return report(FILES.services, id, "service must be an object");
        if (!isNonEmptyString(svc.id)) report(FILES.services, id, "missing or empty id");
        else if (serviceIds.has(svc.id)) report(FILES.services, id, "duplicate service id");
        else serviceIds.add(svc.id);

        const directionOk = DIRECTIONS.includes(svc.direction);
        if (!directionOk) report(FILES.services, id, `direction must be "Up" or "Down", found ${JSON.stringify(svc.direction)}`);
        if (!isNonEmptyString(svc.trainType)) report(FILES.services, id, "missing or empty trainType");
        else usedTrainTypes.add(svc.trainType);
        if (typeof svc.reservedSeatOnly !== "boolean") report(FILES.services, id, "reservedSeatOnly must be a boolean");

        let lineOrder;
        if (!isNonEmptyString(svc.lineId)) {
          report(FILES.services, id, "missing or empty lineId");
        } else if (lineOrders) {
          lineOrder = lineOrders.get(svc.lineId);
          if (!lineOrder) report(FILES.services, id, `references unknown line "${svc.lineId}"`);
        }
        if (isNonEmptyString(svc.lineId) && directionOk) {
          if (!directionsByLine.has(svc.lineId)) directionsByLine.set(svc.lineId, new Set());
          directionsByLine.get(svc.lineId).add(svc.direction);
        }

        if (!Array.isArray(svc.stops) || svc.stops.length < 2) {
          return report(FILES.services, id, "stops must be an array of at least 2 stop times");
        }

        // Stop order must follow the line's station order for the direction (reversed for Up).
        const ordered = lineOrder && directionOk
          ? (svc.direction === "Up" ? [...lineOrder].reverse() : lineOrder)
          : undefined;
        const position = ordered ? new Map(ordered.map((sid, k) => [sid, k])) : undefined;
        let lastPos = -1;
        let lastMinutes = -Infinity;
        svc.stops.forEach((stop, j) => {
          const where = `stops[${j}]`;
          if (!isPlainObject(stop)) return report(FILES.services, id, `${where} must be an object`);
          const sid = stop.stationId;
          if (!isNonEmptyString(sid)) {
            report(FILES.services, id, `${where} missing stationId`);
          } else {
            if (stationIds && !stationIds.has(sid)) report(FILES.services, id, `${where} references unknown station "${sid}"`);
            if (position) {
              const pos = position.get(sid);
              if (pos === undefined) {
                report(FILES.services, id, `${where} station "${sid}" is not on line "${svc.lineId}"`);
              } else if (pos <= lastPos) {
                report(FILES.services, id, `${where} station "${sid}" is out of ${svc.direction} order for line "${svc.lineId}"`);
              } else {
                lastPos = pos;
              }
            }
            if (stop.passThrough !== true && isNonEmptyString(svc.lineId)) {
              if (!stopCountsByLine.has(svc.lineId)) stopCountsByLine.set(svc.lineId, new Map());
              const counts = stopCountsByLine.get(svc.lineId);
              counts.set(sid, (counts.get(sid) ?? 0) + 1);
            }
          }
          if (stop.passThrough !== undefined && typeof stop.passThrough !== "boolean") {
            report(FILES.services, id, `${where} passThrough must be a boolean when present`);
          }
          const m = stop.minutes;
          if (!Number.isInteger(m)) {
            report(FILES.services, id, `${where} minutes must be an integer, found ${JSON.stringify(m)}`);
            return;
          }
          if (m < WINDOW_START || m > WINDOW_END) {
            report(FILES.services, id, `${where} minutes ${m} outside service window ${WINDOW_START}-${WINDOW_END} (06:00-22:30)`);
          }
          if (m < lastMinutes) {
            report(FILES.services, id, `${where} minutes ${m} is earlier than previous stop (${lastMinutes})`);
          }
          lastMinutes = m;
        });
      });

      // Requirement 2.5: each line has an Up and a Down service.
      if (lineOrders) {
        for (const lineId of lineOrders.keys()) {
          const dirs = directionsByLine.get(lineId) ?? new Set();
          for (const d of DIRECTIONS) {
            if (!dirs.has(d)) report(FILES.services, lineId, `line has no ${d} service`);
          }
        }
      }

      // Requirement 4.5: required train types present.
      for (const t of REQUIRED_TYPES) {
        if (!usedTrainTypes.has(t)) report(FILES.services, FILE_LEVEL, `no service of train type "${t}"`);
      }
    }
  }

  // Requirement 3: transfer matrix
  const transfersRaw = load(FILES.transfers);
  if (transfersRaw !== undefined) {
    if (!isPlainObject(transfersRaw)) {
      report(FILES.transfers, FILE_LEVEL, "top-level value must be an object");
    } else {
      const checkTable = (key) => {
        const table = transfersRaw[key];
        if (!isPlainObject(table)) {
          report(FILES.transfers, key, "must be an object keyed by station id");
          return undefined;
        }
        for (const [sid, value] of Object.entries(table)) {
          if (stationIds && !stationIds.has(sid)) report(FILES.transfers, `${key}.${sid}`, `references unknown station "${sid}"`);
          if (!isPositiveInt(value)) report(FILES.transfers, `${key}.${sid}`, `minutes must be a whole number greater than 0, found ${JSON.stringify(value)}`);
        }
        return table;
      };
      const interLine = checkTable("interLineMinutesByStation");
      const sameLine = checkTable("sameLineDefaultMinutes");

      // Requirement 3.1: every station served by more than one line needs an inter-line entry.
      if (interLine && lineOrders) {
        const lineCountByStation = new Map();
        for (const order of lineOrders.values()) {
          for (const sid of new Set(order)) lineCountByStation.set(sid, (lineCountByStation.get(sid) ?? 0) + 1);
        }
        for (const [sid, count] of lineCountByStation) {
          if (count > 1 && !Object.hasOwn(interLine, sid)) {
            report(FILES.transfers, `interLineMinutesByStation.${sid}`, `station is served by ${count} lines but has no inter-line transfer entry`);
          }
        }
      }

      // Requirement 3.2: a station where two services of the same line both stop
      // is a possible same-line transfer point and needs a default.
      if (sameLine && servicesValid) {
        const needed = new Set();
        for (const counts of stopCountsByLine.values()) {
          for (const [sid, n] of counts) if (n > 1) needed.add(sid);
        }
        for (const sid of [...needed].sort()) {
          if (!Object.hasOwn(sameLine, sid)) {
            report(FILES.transfers, `sameLineDefaultMinutes.${sid}`, "two or more services of one line stop here but there is no same-line transfer default");
          }
        }
      }
    }
  }

  // Requirement 4: JR Pass rules
  const passRaw = load(FILES.passRules);
  if (passRaw !== undefined) {
    if (!isPlainObject(passRaw) || !Array.isArray(passRaw.rules)) {
      report(FILES.passRules, FILE_LEVEL, 'top-level value must be an object with a "rules" array');
    } else {
      /** @type {Map<string, any>} */
      const byType = new Map();
      passRaw.rules.forEach((r, i) => {
        const id = isPlainObject(r) && isNonEmptyString(r.trainType) ? r.trainType : `#${i}`;
        if (!isPlainObject(r)) return report(FILES.passRules, id, "rule must be an object");
        if (!isNonEmptyString(r.trainType)) return report(FILES.passRules, id, "missing or empty trainType");
        if (byType.has(r.trainType)) report(FILES.passRules, id, "duplicate rule for train type");
        else byType.set(r.trainType, r);
        if (typeof r.covered !== "boolean") {
          report(FILES.passRules, id, "covered must be a boolean");
        } else if (!r.covered && !isPositiveInt(r.surchargeJpy)) {
          report(FILES.passRules, id, `not-covered train type needs surchargeJpy as a whole number of JPY greater than 0, found ${JSON.stringify(r.surchargeJpy)}`);
        }
        if (r.surchargeJpy !== undefined && !(Number.isInteger(r.surchargeJpy) && r.surchargeJpy >= 0)) {
          report(FILES.passRules, id, "surchargeJpy must be a non-negative whole number when present");
        }
      });

      for (const t of [...usedTrainTypes].sort()) {
        if (!byType.has(t)) report(FILES.passRules, t, "train type is used in services but has no JR Pass rule");
      }
      for (const t of NOT_COVERED_TYPES) {
        const r = byType.get(t);
        if (!r) report(FILES.passRules, t, "missing rule (must be marked not covered)");
        else if (r.covered !== false) report(FILES.passRules, t, "must be marked not covered (covered: false)");
      }
      for (const t of COVERED_TYPES) {
        const r = byType.get(t);
        if (!r) report(FILES.passRules, t, "missing rule (must be marked covered)");
        else if (r.covered !== true) report(FILES.passRules, t, "must be marked covered (covered: true)");
      }
    }
  }

  return violations;
}

function main() {
  const arg = process.argv[2];
  const dataDir = arg ? resolve(process.cwd(), arg) : DEFAULT_DATA_DIR;
  const violations = validateDataset(dataDir);
  if (violations.length > 0) {
    for (const v of violations) console.error(`${v.file}: ${v.id}: ${v.message}`);
    console.error(`\nvalidate-timetables: ${violations.length} violation(s) found in ${dataDir}`);
    process.exit(1);
  }
  console.log(`validate-timetables: dataset OK (${dataDir})`);
  process.exit(0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

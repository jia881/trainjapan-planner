// One-off generator that produced the bundled sample data (services.json, transfers.json, jr-pass-rules.json); not used at runtime.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src", "data");
const stations = JSON.parse(readFileSync(resolve(dataDir, "stations.json"), "utf8"));
const lines = JSON.parse(readFileSync(resolve(dataDir, "lines.json"), "utf8"));
const lineById = Object.fromEntries(lines.map((l) => [l.id, l]));
const S = (n) => "STA_" + n;

// Cumulative travel minutes (Nozomi-class pace) from the first station in line (Down) order.
const CUM = {
  LN_TOKAIDO_SHINKANSEN: [0, 7, 18, 55, 75, 100, 125, 150],
  LN_SANYO_SHINKANSEN: [0, 12, 25, 45, 85, 120, 135],
  LN_KYUSHU_SHINKANSEN: [0, 12, 33, 80],
  LN_TOHOKU_SHINKANSEN: [0, 5, 25, 50, 85, 105, 145, 195],
  LN_HOKURIKU_SHINKANSEN: [0, 5, 25, 50, 65, 80, 130, 150, 175, 190],
  LN_KOSEI_THUNDERBIRD: [0, 25, 60, 80, 85],
  LN_YAMANOTE: [0, 10, 22, 30, 40, 55],
  LN_NARITA_EXPRESS: [0, 55, 65, 80, 90],
};

// Templates: line, abbreviation, train type, factor, reserved-only, stop subset (null = all),
// departure minutes (at the first station of the travel direction) for Down and Up.
const T = (line, abbr, type, factor, reserved, stops, down, up) => ({ line, abbr, type, factor, reserved, stops, down, up });
const TEMPLATES = [
  T("LN_TOKAIDO_SHINKANSEN", "TKD", "Nozomi", 1, false, ["TOKYO", "SHINAGAWA", "SHIN_YOKOHAMA", "NAGOYA", "KYOTO", "SHIN_OSAKA"],
    [380, 440, 500, 580, 700, 820, 940, 1060], [390, 450, 520, 600, 720, 840, 960, 1080]),
  T("LN_TOKAIDO_SHINKANSEN", "TKD", "Hikari", 1.35, false, null, [370, 630, 930], [385, 645, 945]),
  T("LN_SANYO_SHINKANSEN", "SNY", "Nozomi", 1, false, ["SHIN_OSAKA", "OKAYAMA", "HIROSHIMA", "KOKURA", "HAKATA"],
    [450, 510, 590, 710, 830, 950, 1070, 1190], [400, 470, 540, 620, 740, 860, 980, 1100]),
  T("LN_SANYO_SHINKANSEN", "SNY", "Sakura", 1.1, false, null, [440, 680, 920, 1160], [430, 670, 910, 1150]),
  T("LN_SANYO_SHINKANSEN", "SNY", "Hikari", 1.4, false, null, [600], [610]),
  T("LN_KYUSHU_SHINKANSEN", "KYS", "Sakura", 1.1, false, null, [480, 700, 920, 1140], [500, 720, 940, 1160]),
  T("LN_KYUSHU_SHINKANSEN", "KYS", "Mizuho", 1, true, ["HAKATA", "KUMAMOTO", "KAGOSHIMA_CHUO"], [460, 760, 1060], [440, 740, 1040]),
  T("LN_TOHOKU_SHINKANSEN", "THK", "Hayabusa", 1, true, ["TOKYO", "UENO", "OMIYA", "SENDAI", "MORIOKA", "SHIN_AOMORI"],
    [400, 520, 700, 1000], [410, 530, 710, 1010]),
  T("LN_TOHOKU_SHINKANSEN", "THK", "Yamabiko", 1.3, false, null, [600, 900], [610, 910]),
  T("LN_HOKURIKU_SHINKANSEN", "HKR", "Kagayaki", 1, true, ["TOKYO", "UENO", "OMIYA", "NAGANO", "TOYAMA", "KANAZAWA", "TSURUGA"],
    [420, 540, 660, 780, 900], [400, 520, 640, 760, 880]),
  T("LN_HOKURIKU_SHINKANSEN", "HKR", "Hakutaka", 1.25, false, null, [480, 840], [500, 860]),
  // Departures 6 minutes after Kagayaki arrives at Tsuruga (arrival = dep + 190) give tight connections.
  T("LN_KOSEI_THUNDERBIRD", "KSI", "Thunderbird", 1, false, null, [616, 736, 856, 1000, 1120], [400, 600, 800]),
  T("LN_YAMANOTE", "YMN", "Yamanote", 1, false, null, [480], [500]),
  T("LN_NARITA_EXPRESS", "NEX", "Narita Express", 1, true, null, [380, 440, 500, 560], [400, 460]),
];

const services = [];
for (const t of TEMPLATES) {
  const order = lineById[t.line].stationIds;
  const cum = CUM[t.line];
  const subset = t.stops ? new Set(t.stops.map(S)) : null;
  for (const dir of ["Down", "Up"]) {
    const deps = dir === "Down" ? t.down : t.up;
    const total = cum[cum.length - 1];
    const seq = order.map((id, i) => ({ id, m: dir === "Down" ? cum[i] : total - cum[i] }));
    if (dir === "Up") seq.reverse();
    deps.forEach((dep, n) => {
      const stops = seq.map(({ id, m }) => {
        const minutes = dep + Math.round(m * t.factor);
        return subset && !subset.has(id) ? { stationId: id, minutes, passThrough: true } : { stationId: id, minutes };
      });
      services.push({
        id: `SVC_${t.type.toUpperCase().replace(/ /g, "_")}_${t.abbr}_${dir.toUpperCase()}_${n + 1}`,
        lineId: t.line,
        direction: dir,
        trainType: t.type,
        reservedSeatOnly: t.reserved,
        stops,
      });
    });
  }
}
for (const s of services) {
  for (const p of s.stops) if (p.minutes < 360 || p.minutes > 1350) throw new Error(`${s.id} out of window`);
}
console.log(`services: ${services.length}`);

const multi = { TOKYO: 10, SHINAGAWA: 6, UENO: 6, OMIYA: 6, SHIBUYA: 6, SHINJUKU: 8, KYOTO: 6, SHIN_OSAKA: 8, HAKATA: 8, TSURUGA: 5 };
const transfers = {
  interLineMinutesByStation: Object.fromEntries(Object.entries(multi).map(([k, v]) => [S(k), v])),
  sameLineDefaultMinutes: Object.fromEntries(stations.map((s) => [s.id, 4])),
};

const passRules = {
  rules: [
    { trainType: "Nozomi", covered: false, surchargeJpy: 4900 },
    { trainType: "Mizuho", covered: false, surchargeJpy: 3500 },
    { trainType: "Hikari", covered: true },
    { trainType: "Sakura", covered: true },
    { trainType: "Hayabusa", covered: true },
    { trainType: "Yamabiko", covered: true },
    { trainType: "Kagayaki", covered: true },
    { trainType: "Hakutaka", covered: true },
    { trainType: "Thunderbird", covered: true },
    { trainType: "Yamanote", covered: true },
    { trainType: "Narita Express", covered: true },
  ],
};

const write = (f, d) => writeFileSync(resolve(dataDir, f), JSON.stringify(d, null, 2) + "\n");
write("services.json", services);
write("transfers.json", transfers);
write("jr-pass-rules.json", passRules);

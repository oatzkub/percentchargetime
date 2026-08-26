#!/usr/bin/env node
/**
 * build-charging-data.mjs
 *
 * Regenerates lib/chargingData.generated.ts from raw telemetry CSVs in ChargeData/.
 * Dev-time only — the output is committed, the app itself stays static (Vercel-friendly).
 *
 * Derives, from BYD Dolphin Extended DC sessions on >=120 kW-class cabinets:
 *   1. Power curves P(SOC) split into battery-temperature bands  (cool <41C, warm 41-45C, hot >=45C)
 *   2. Battery heat-rate distribution (degC per kWh charged) via per-session regression
 *   3. Effective displayed capacity (kWh per 1% SOC) from session energy / dSOC
 *   4. Back-tests the thermal model against every real session and prints error stats
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA_DIR = path.join(ROOT, "ChargeData");
const OUT_FILE = path.join(ROOT, "lib", "chargingData.generated.ts");

// ---------- tunables ----------
const TIER_A_MIN_PEAK_KW = 78; // cabinet capable of near car-limit => 120kW+ class
const TEMP_BANDS = { cool: (t) => t < 41, warm: (t) => t >= 41 && t < 45, hot: (t) => t >= 45 };
const BAND_NAMES = ["cool", "warm", "hot"];
const AMBIENT_OFFSET_C = 3; // assumption: batt start temp ~= ambient + 3 after driving
const SHARED_CAP_KW = 58;   // measured plateau when two cars share one cabinet
const SIM_STEP = 0.2;       // SOC % per simulation step

// ---------- load & clean ----------
function* csvRows(dir) {
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".csv"))) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    const lines = text.split(/\r?\n/);
    const header = lines[0].split(",").map((h) => h.trim());
    const col = (name) => header.findIndex((h) => h.startsWith(name));
    const C = {
      sid: col("Charging session ID"),
      ts: col("Point timestamp"),
      soc: col("Battery"),
      kw: col("Power"),
      tmax: col("Maximum battery temperature"),
      kwh: col("Accumulated charging capacity"),
    };
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i]) continue;
      const c = lines[i].split(",");
      yield {
        file: f,
        sid: c[C.sid].trim(),
        ts: +c[C.ts],
        soc: +c[C.soc],
        kw: +c[C.kw],
        tmax: +c[C.tmax],
        kwh: +c[C.kwh],
      };
    }
  }
}

const sessions = new Map(); // sid -> {rows:[], kwhTotal}
const seen = new Set();
let totalRaw = 0;
for (const r of csvRows(DATA_DIR)) {
  totalRaw++;
  const key = `${r.sid}@${r.ts}`;
  if (seen.has(key)) continue; // overlapping export files
  seen.add(key);
  if (!Number.isFinite(r.soc) || !Number.isFinite(r.kw)) continue;
  if (r.soc < 0 || r.soc > 100.5 || r.kw < 0 || r.kw > 95) continue;
  if (!Number.isFinite(r.tmax) || r.tmax <= 0) continue;
  if (!sessions.has(r.sid)) sessions.set(r.sid, { rows: [], kwh0: r.kwh });
  const s = sessions.get(r.sid);
  s.rows.push(r);
  s.kwh0 = Math.min(s.kwh0, r.kwh);
}

for (const s of sessions.values()) {
  s.rows.sort((a, b) => a.ts - b.ts);
  s.startSoc = s.rows[0].soc;
  s.endSoc = s.rows[s.rows.length - 1].soc;
  s.maxKw = Math.max(...s.rows.map((r) => r.kw));
  s.tStart = s.rows[0].tmax;
  s.tEnd = s.rows[s.rows.length - 1].tmax;
  s.kwh = s.rows[s.rows.length - 1].kwh - s.kwh0;
  s.durMin = (s.rows[s.rows.length - 1].ts - s.rows[0].ts) / 60;
  // charging-only window (drop leading idle/pre-charge rows)
  const firstOn = s.rows.findIndex((r) => r.kw >= 5);
  const lastOnArr = s.rows.map((r) => r.kw >= 1).lastIndexOf(true);
  s.chargeStartTs = s.rows[Math.max(0, firstOn)].ts;
  s.chargeEndTs = s.rows[lastOnArr < 0 ? s.rows.length - 1 : lastOnArr].ts;
  s.chargeMin = (s.chargeEndTs - s.chargeStartTs) / 60;
}

// tier A = sessions where the cabinet demonstrably delivers near the car's limit
const tierA = [...sessions.entries()].filter(([, s]) => s.maxKw >= TIER_A_MIN_PEAK_KW);

// ---------- heat rate: per-session least-squares slope of T vs kWh ----------
function slope(rows, kwh0) {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const r of rows) {
    if (r.kw < 20) continue; // only meaningful charge phases
    const x = r.kwh - kwh0, y = r.tmax;
    n++; sx += x; sy += y; sxx += x * x; sxy += x * y;
  }
  if (n < 10) return null;
  const den = n * sxx - sx * sx;
  return den === 0 ? null : (n * sxy - sx * sy) / den; // degC per kWh
}

const heatRates = [];
for (const [sid, s] of tierA) {
  const b = slope(s.rows, s.kwh0);
  if (b !== null && b > -0.2 && b < 0.8 && s.kwh > 8) heatRates.push({ sid, rate: b });
}
heatRates.sort((a, b) => a.rate - b.rate);
const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
const HEAT = heatRates.length
  ? { p25: q(heatRates, 0.25).rate, p50: q(heatRates, 0.5).rate, p75: q(heatRates, 0.75).rate }
  : { p25: 0.15, p50: 0.3, p75: 0.45 };

// ---------- effective capacity: kWh per displayed 1% ----------
const capSamples = [];
for (const [, s] of tierA) {
  const dsoc = s.endSoc - s.startSoc;
  if (dsoc >= 35 && s.kwh > 5) capSamples.push(s.kwh / dsoc);
}
capSamples.sort((a, b) => a - b);
const KWH_PER_PERCENT = capSamples.length ? q(capSamples, 0.5) : 0.6048;

// ---------- power curves per temperature band ----------
const cells = { cool: new Map(), warm: new Map(), hot: new Map() };
for (const [, s] of tierA) {
  for (const r of s.rows) {
    if (r.kw < 4) continue; // ignore pauses
    const band = BAND_NAMES.find((b) => TEMP_BANDS[b](r.tmax));
    const pct = Math.min(100, Math.round(r.soc));
    const m = cells[band];
    if (!m.has(pct)) m.set(pct, []);
    m.get(pct).push(r.kw);
  }
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// global tail (SOC>=96): pooled across bands, thin per-band samples would be noise
const tailCells = new Map();
for (const [, s] of tierA) {
  for (const r of s.rows) {
    const pct = Math.round(r.soc);
    if (r.kw >= 1 && pct >= 96 && pct <= 100) {
      if (!tailCells.has(pct)) tailCells.set(pct, []);
      tailCells.get(pct).push(r.kw);
    }
  }
}
const GLOBAL_TAIL = Array.from({ length: 101 }, (_, i) => {
  const v = i >= 96 ? tailCells.get(i) : undefined;
  // only trust densely-sampled tail points; sparse ones stay as the band's step
  return v && v.length >= 8 ? Math.min(95, Math.max(3, median(v))) : null;
});

function bandCurve(map) {
  const raw = Array.from({ length: 101 }, (_, i) => {
    const v = map.get(i);
    // need >=3 samples; ignore the sparse SOC=100 tail (near-zero current)
    return v && v.length >= 3 && i < 100 ? median(v) : null;
  });
  // smoothing: +-1 for well-sampled cells, +-2 for thin cells (kills single-cell
  // zigzag like the 51-58% dip without flattening real macro steps)
  const sm = raw.map((v, i) => {
    if (v == null) return null;
    const n = map.get(i)?.length ?? 0;
    const w = (n >= 8 ? [raw[i - 1], v, raw[i + 1]] : [raw[i - 2], raw[i - 1], v, raw[i + 1], raw[i + 2]])
      .filter((x) => x != null);
    return median(w);
  });
  // fill interior gaps linearly, edges by nearest value
  const out = [...sm];
  const idx = out.map((v, i) => (v == null ? null : i)).filter((x) => x !== null);
  if (!idx.length) return null;
  for (let i = 0; i < 101; i++) {
    if (out[i] != null) continue;
    const prev = idx.filter((j) => j < i).pop();
    const next = idx.find((j) => j > i);
    if (prev == null) { out[i] = out[next]; continue; }
    if (next == null) { out[i] = out[prev]; continue; }
    const t = (i - prev) / (next - prev);
    out[i] = out[prev] + t * (out[next] - out[prev]);
  }
  // overlay only the densely-sampled knee at SOC=96; sparser tail points are noise
  if (GLOBAL_TAIL[96] != null) out[96] = GLOBAL_TAIL[96];
  return out.map((v) => Math.min(95, Math.max(3, Math.round(v * 10) / 10)));
}

const curves = {};
let fallbackCurve =
  bandCurve(cells.warm) ?? bandCurve(cells.hot) ?? bandCurve(cells.cool) ?? null;
if (!fallbackCurve) throw new Error("no curve data at all");
for (const b of BAND_NAMES) curves[b] = bandCurve(cells[b]) ?? fallbackCurve;

// ---------- back-test ----------
function simulate(startSoc, endSoc, tStart, heatRate) {
  let t = tStart, minutes = 0, kwh = 0;
  for (let p = startSoc; p < endSoc; p += SIM_STEP) {
    const band = t < 41 ? "cool" : t < 45 ? "warm" : "hot";
    const kw = curves[band][Math.min(100, Math.floor(p))];
    minutes += ((KWH_PER_PERCENT * SIM_STEP) / kw) * 60;
    kwh += KWH_PER_PERCENT * SIM_STEP;
    t = tStart + heatRate * kwh;
  }
  return minutes;
}

console.log(`rows=${totalRaw} unique=${seen.size} sessions=${sessions.size} tierA=${tierA.length}`);
console.log(`heat rate degC/kWh: p25=${HEAT.p25.toFixed(3)} p50=${HEAT.p50.toFixed(3)} p75=${HEAT.p75.toFixed(3)} (n=${heatRates.length})`);
console.log(`kWh per displayed %%: ${KWH_PER_PERCENT.toFixed(4)} (${(KWH_PER_PERCENT * 100).toFixed(2)} kWh/full)`);

// raw back-test, then derive an empirical calibration factor (handshake, cell-
// balancing pauses and other sub-resolution overhead make real time longer).
function runBackTest(calibration) {
  const out = [];
  for (const [sid, s] of tierA) {
    if (s.chargeMin <= 0) continue;
    const pred = simulate(s.startSoc, s.endSoc, s.tStart, HEAT.p50) * calibration;
    out.push({ sid, real: s.chargeMin, pred, err: (pred - s.chargeMin) / s.chargeMin * 100 });
  }
  return out;
}

const rawRuns = runBackTest(1);
const ratios = rawRuns.map((r) => r.real / r.pred).sort((a, b) => a - b);
const CALIBRATION = q(ratios, 0.5);

console.log("\nBack-test vs real sessions (predict minutes to reach session end SOC):");
let errs = [];
for (const r of runBackTest(CALIBRATION)) {
  errs.push(Math.abs(r.err));
  console.log(
    `  s${String(r.sid).padStart(3)} ${r.real.toFixed(0)}min real -> ${r.pred.toFixed(0)}min pred  err=${r.err.toFixed(1)}%`
  );
}
const mape = errs.reduce((a, b) => a + b, 0) / (errs.length || 1);
console.log(`calibration = x${CALIBRATION.toFixed(3)}`);
console.log(`MAPE = ${mape.toFixed(1)}%  worst = ${Math.max(...errs).toFixed(1)}%`);

// ---------- emit TS ----------
const fmtArr = (a) => `[${a.join(",")}]`;
const ts = `// AUTO-GENERATED by scripts/build-charging-data.mjs — DO NOT EDIT BY HAND
// Source: ChargeData/*.csv (${seen.size} telemetry rows, ${tierA.length} sessions on >=120 kW-class DC cabinets)
//
// Model: power is a step function of SOC and current battery temperature.
// Battery heats while charging (~HEAT_RATE_C_PER_KWH), which is what makes the
// curve path-dependent (speed at 65% differs between a 10% start and a 55% start).

export const GENERATED_NOTE = "${new Date().toISOString()}";

/** median kW per 1% SOC, indexed 0..100, per battery-temp band (degC) */
export const POWER_CURVES: Record<"cool" | "warm" | "hot", number[]> = {
  cool: ${fmtArr(curves.cool)},
  warm: ${fmtArr(curves.warm)},
  hot: ${fmtArr(curves.hot)},
};

/** battery heating while charging, degC per kWh (p25/p50/p75 of measured sessions) */
export const HEAT_RATE_C_PER_KWH = { p25: ${HEAT.p25}, p50: ${HEAT.p50}, p75: ${HEAT.p75} };

/** kWh per displayed 1% SOC (measured: energy/dSOC across long sessions) */
export const KWH_PER_PERCENT = ${KWH_PER_PERCENT.toFixed(4)};

/** assumption: battery temp at plug-in ~= ambient + this offset */
export const AMBIENT_TO_BATT_OFFSET_C = ${AMBIENT_OFFSET_C};

/** measured plateau when two cars share one cabinet (kW) */
export const SHARED_CAP_KW = ${SHARED_CAP_KW};

/**
 * wall-clock calibration: handshake, balancing pauses and other sub-resolution
 * overhead observed when back-testing against ${rawRuns.length} real sessions (median real/predicted).
 */
export const TIME_CALIBRATION = ${CALIBRATION.toFixed(3)};
`;
fs.writeFileSync(OUT_FILE, ts);
console.log(`\nwrote ${path.relative(ROOT, OUT_FILE)}`);

// BYD Dolphin Extended — charging-time model derived from real DC telemetry
// (>=120 kW-class cabinets). Constants come from scripts/build-charging-data.mjs.
//
// Key insight from the data: power is a step function of SOC *and* battery
// temperature, and the pack heats while charging (~HEAT_RATE_C_PER_KWH).
// That heat is why speed at 65% differs between a 10% start and a 55% start,
// so predictions simulate the temperature path instead of using one static curve.
//
// Cabinet sharing physics: the car never draws more than ~88 kW, so even a
// 180 kW cabinet shared by two cars still feeds one Dolphin at full tilt,
// while a 120 kW cabinet shared drops to ~58 kW per car (measured plateau).
import {
  POWER_CURVES,
  HEAT_RATE_C_PER_KWH,
  KWH_PER_PERCENT,
  AMBIENT_TO_BATT_OFFSET_C,
  SHARED_CAP_KW,
  TIME_CALIBRATION,
} from "./chargingData.generated";

export const BATTERY_CAPACITY_KWH = KWH_PER_PERCENT * 100;

const SIM_STEP = 0.2; // % SOC per simulation step

type Band = keyof typeof POWER_CURVES;
export type CabinetClass = 120 | 180;

export interface ChargeScenario {
  /** ambient (outside) temperature in °C; used to estimate battery temp at plug-in */
  ambientC?: number;
  /** explicit battery temperature at plug-in °C (overrides ambientC estimate) */
  battTempC?: number;
  /** cabinet rating class; only matters when `shared` (default 180) */
  cabinet?: CabinetClass;
  /** another car is drawing from the same cabinet */
  shared?: boolean;
}

export interface TimeEstimate {
  minutes: number;
  min: number;
  max: number;
  kwh: number;
  endBattTempC: number;
}

export interface TracePoint {
  percent: number;
  kw: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** estimated battery temperature when plugging in */
function startTemp(scenario: ChargeScenario): number {
  if (scenario.battTempC != null) return clamp(scenario.battTempC, 20, 50);
  return clamp((scenario.ambientC ?? 33) + AMBIENT_TO_BATT_OFFSET_C, 26, 44);
}

function bandFor(tempC: number): Band {
  return tempC < 41 ? "cool" : tempC < 45 ? "warm" : "hot";
}

/** instantaneous kW at an SOC for the given battery temp + cabinet/sharing */
function powerAt(soc: number, battTempC: number, scenario: ChargeScenario): number {
  const idx = clamp(Math.floor(soc), 0, 100);
  let kw = POWER_CURVES[bandFor(battTempC)][idx];
  // a shared 120 kW cabinet halves the available power; a shared 180 kW one
  // still exceeds what the car will ever draw
  if (scenario.shared && (scenario.cabinet ?? 180) === 120) {
    kw = Math.min(kw, SHARED_CAP_KW);
  }
  return kw;
}

interface SimResult {
  minutes: number;
  kwh: number;
  endBattTempC: number;
  trace: TracePoint[];
}

function simulate(
  from: number,
  to: number,
  tStart: number,
  heatRate: number,
  scenario: ChargeScenario
): SimResult {
  let minutes = 0;
  let kwh = 0;
  const trace: TracePoint[] = [];
  for (let p = from; p < to - 1e-9; p += SIM_STEP) {
    const stepPct = Math.min(SIM_STEP, to - p);
    const kw = powerAt(p, tStart + heatRate * kwh, scenario);
    minutes += ((KWH_PER_PERCENT * stepPct) / kw) * 60;
    kwh += KWH_PER_PERCENT * stepPct;

    const crossedInteger = Math.floor(p / 1) !== Math.floor((p + stepPct) / 1);
    if (crossedInteger || p === from) {
      trace.push({ percent: Math.min(100, Math.round(p + stepPct)), kw });
    }
  }
  return { minutes: minutes * TIME_CALIBRATION, kwh, endBattTempC: tStart + heatRate * kwh, trace };
}

/**
 * เวลาชาร์จจาก % เริ่มต้น ถึง % เป้าหมาย พร้อมช่วงคาดการณ์ (min–max)
 * จากความแปรปรวนของอัตราความร้อนสะสมในเซสชันจริง
 */
export function calcTimeFromPercent(
  from: number,
  to: number = 100,
  scenario: ChargeScenario = {}
): TimeEstimate {
  const f = clamp(from, 0, 99.99);
  const t = clamp(to, f, 100);
  const tStart = startTemp(scenario);

  const slow = simulate(f, t, tStart, HEAT_RATE_C_PER_KWH.p75, scenario); // heats fast -> longer
  const mid = simulate(f, t, tStart, HEAT_RATE_C_PER_KWH.p50, scenario);
  const fast = simulate(f, t, tStart, HEAT_RATE_C_PER_KWH.p25, scenario); // stays cool -> shorter

  return {
    minutes: mid.minutes,
    min: fast.minutes,
    max: slow.minutes,
    kwh: mid.kwh,
    endBattTempC: mid.endBattTempC,
  };
}

/**
 * % ที่จะได้รับหลังชาร์จ X นาที (ใช้พาธอุณหภูมิ median)
 */
export function calcPercentFromTime(
  currentPercent: number,
  minutes: number,
  scenario: ChargeScenario = {}
): number {
  const from = clamp(currentPercent, 0, 99.99);
  const tStart = startTemp(scenario);
  const heat = HEAT_RATE_C_PER_KWH.p50;

  let remaining = minutes / TIME_CALIBRATION;
  let kwh = 0;
  let p = from;
  while (remaining > 0 && p < 100) {
    const kw = powerAt(p, tStart + heat * kwh, scenario);
    const timeForStep = ((KWH_PER_PERCENT * SIM_STEP) / kw) * 60;
    if (remaining >= timeForStep && p + SIM_STEP <= 100) {
      remaining -= timeForStep;
      kwh += KWH_PER_PERCENT * SIM_STEP;
      p = Math.min(100, p + SIM_STEP);
    } else {
      p += SIM_STEP * (remaining / timeForStep);
      remaining = 0;
    }
  }
  return clamp(Math.round(p * 10) / 10, from, 100);
}

/** กำลังไฟ ณ % ปัจจุบัน สำหรับกรณีเสียบใหม่ที่เงื่อนไขตาม scenario */
export function speedAt(percent: number, scenario: ChargeScenario = {}): number {
  return powerAt(clamp(percent, 0, 100), startTemp(scenario), scenario);
}

/** rolling median(3) then light MA(3) — removes single-cell spikes/zigzag in the display curve */
function smoothSeries(values: number[]): number[] {
  const med = values.map((_, i) => {
    const w = [values[i - 1], values[i], values[i + 1]].filter(
      (x) => x != null && Number.isFinite(x)
    ) as number[];
    w.sort((a, b) => a - b);
    return w[Math.floor(w.length / 2)];
  });
  return med.map((_, i) => {
    const w = [med[i - 1], med[i], med[i + 1]].filter(
      (x) => x != null && Number.isFinite(x)
    ) as number[];
    return w.reduce((a, b) => a + b, 0) / w.length;
  });
}

/** trajectory kW ตลอดเส้นทาง 0→100% ตาม scenario (สำหรับกราฟ) — smoothed for readability */
export function buildChartTrace(scenario: ChargeScenario = {}): TracePoint[] {
  const { trace } = simulate(0, 100, startTemp(scenario), HEAT_RATE_C_PER_KWH.p50, scenario);
  const bySoc = new Map<number, TracePoint>();
  for (const pt of trace) bySoc.set(pt.percent, pt);
  const rawKw = Array.from({ length: 101 }, (_, i) => ({
    fallback: powerAt(i, startTemp(scenario), scenario),
    kw: bySoc.get(i)?.kw ?? null,
  }));
  const filled = rawKw.map((r) => r.kw ?? r.fallback);
  const smooth = smoothSeries(filled);
  return smooth.map((kw, i) => ({ percent: i, kw }));
}

/** แปลงนาทีเป็น ชม. นาที */
export function formatMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (h === 0) return `${m} นาที`;
  if (m === 0) return `${h} ชั่วโมง`;
  return `${h} ชั่วโมง ${m} นาที`;
}

// ---------------------------------------------------------------------------
// Trip planning (long-distance, start from full battery)
// Defaults derived from the owner's real trip telemetry (Electro Trips):
// highway median consumption 3.77 km/% at 86 km/h moving average.
// ---------------------------------------------------------------------------

export const TRIP_DEFAULTS = {
  kmPerPct: 3.77,
  cruiseKmh: 86,
  /** exit ramp + plug-in + payment + re-entry — 6 min matches typical highway-plaza stops */
  stopOverheadMin: 6,
  arriveBufferPct: 6, // default: arrive with at least this much left
};

/**
 * While cruising the pack stays near-flat — ram air + TMS keep the temperature
 * from rising (measured median 0.0 °C per drive-hour across 29 highway trips),
 * but a HOT pack relaxes back toward the ambient baseline (~0.3 /h: a run that
 * started at ~44 °C cooled to ~37 °C over 3.5 h of driving). Practically all
 * heat comes from CHARGING itself (~HEAT_RATE_C_PER_KWH, already net of the
 * battery cooling system), so trip temperature flows continuously:
 * charge -> hotter, drive -> drifts back toward baseline.
 */
const PACK_RELAX_PER_HOUR = 0.3;

export interface TripStop {
  order: number;
  /** cumulative km where the stop happens */
  atKm: number;
  /** driving minutes accumulated before this stop */
  afterDriveMin: number;
  fromPct: number;
  toPct: number;
  /** pure charging time, excluding stopOverheadMin */
  chargeMin: number;
}

export interface TripPlan {
  feasible: boolean;
  distanceKm: number;
  stops: TripStop[];
  driveMin: number;
  /** sum of pure charging minutes across stops */
  chargeMin: number;
  /** plug-in/payment overhead, `stops.length` × stopOverheadMin */
  overheadMin: number;
  totalMin: number;
  /** SOC remaining when reaching the destination */
  arrivalPct: number;
  strategy: string;
}

export interface TripOptions extends ChargeScenario {
  kmPerPct?: number;
  cruiseKmh?: number;
  /** minimum SOC to keep when arriving at the destination (default 6%) */
  arriveBufferPct?: number;
}

// --- speed <-> efficiency coupling -----------------------------------------
// Least-squares fit over 36 real trips:  kWh/100km ≈ 14.95 + 2.7487e-4 · v²
// (rolling losses flat, aero ∝ v²; R²≈0.31 per-trip noise, anchored so that
// E(86 km/h) matches the measured highway median of 17.06 kWh/100km exactly)
const SPEED_EFF_ALPHA = 14.947;
const SPEED_EFF_BETA = 2.748718e-4;
const SPEED_EFF_ANCHOR_V = 86;
const SPEED_EFF_ANCHOR_E =
  SPEED_EFF_ALPHA + SPEED_EFF_BETA * SPEED_EFF_ANCHOR_V * SPEED_EFF_ANCHOR_V;

/** shape factor of consumption vs speed, normalised to 1.0 at 86 km/h */
function effShape(vKmh: number): number {
  return (
    (SPEED_EFF_ALPHA + SPEED_EFF_BETA * vKmh * vKmh) / SPEED_EFF_ANCHOR_E
  );
}

/**
 * ปรับประหยัดหวา (km/%) เมื่อเปลี่ยนความเร็วครุยส์ — ยืด/หุบตามเส้นโค้งจริงจาก trips
 * @param eAtFromV ค่าประหยัดหวาที่ผู้ใช้ยืนยันไว้ที่ความเร็ว fromV
 */
export function scaleEfficiencyForSpeed(
  eAtFromV: number,
  fromV: number,
  toV: number
): number {
  const s = effShape(toV) / effShape(fromV);
  return clamp(eAtFromV / s, 1.5, 8);
}

function chargeMinutes(
  fromPct: number,
  toPct: number,
  scenario: ChargeScenario,
  tStart: number
): { minutes: number; endTemp: number } {
  const r = simulate(fromPct, toPct, tStart, HEAT_RATE_C_PER_KWH.p50, scenario);
  return { minutes: r.minutes, endTemp: r.endBattTempC };
}

interface ResolvedTripOpts {
  kmPerPct: number;
  cruiseKmh: number;
  arriveBufferPct: number;
  ambientC?: number;
  battTempC?: number;
  cabinet: CabinetClass;
  shared: boolean;
}

function replayPolicy(
  distanceKm: number,
  floor: number,
  ceil: number,
  opts: ResolvedTripOpts
): TripPlan | null {
  const { kmPerPct, cruiseKmh, arriveBufferPct } = opts;
  const baseT = startTemp(opts);
  let soc = 100;
  let posKm = 0;
  let driveMin = 0;
  let packTemp = baseT; // continuous battery-temperature state through the trip
  let chargeMinTotal = 0;
  const stops: TripStop[] = [];

  while (true) {
    const maxDriveKm = (soc - arriveBufferPct) * kmPerPct;
    if (posKm + maxDriveKm >= distanceKm) {
      // final leg straight to destination
      const legKm = distanceKm - posKm;
      const legMin = legKm / cruiseKmh * 60;
      driveMin += legMin;
      packTemp += (baseT - packTemp) * PACK_RELAX_PER_HOUR * (legMin / 60);
      posKm = distanceKm;
      soc -= legKm / kmPerPct;
      break;
    }
    // drive this leg; stop early if the destination falls inside it — but only
    // if arriving there would still respect the arrival buffer, otherwise we
    // must charge (at floor) even though the destination is within reach
    const legStartSoc = soc;
    const legKm = (soc - floor) * kmPerPct;
    const kmToDest = distanceKm - posKm;
    const socIfRunToDest = legStartSoc - kmToDest / kmPerPct;
    if (legKm >= kmToDest && socIfRunToDest >= arriveBufferPct) {
      const legMin = kmToDest / cruiseKmh * 60;
      driveMin += legMin;
      packTemp += (baseT - packTemp) * PACK_RELAX_PER_HOUR * (legMin / 60);
      posKm = distanceKm;
      soc = socIfRunToDest;
      break;
    }
    const fullLegMin = legKm / cruiseKmh * 60;
    driveMin += fullLegMin;
    // cruising relaxes a hot pack back toward the baseline
    packTemp += (baseT - packTemp) * PACK_RELAX_PER_HOUR * (fullLegMin / 60);
    posKm += legKm;

    // charging adds heat on top of wherever the pack currently is
    const { minutes: cmin, endTemp } = chargeMinutes(floor, ceil, opts, clamp(packTemp, 20, 48));
    packTemp = endTemp;
    stops.push({
      order: stops.length + 1,
      atKm: Math.round(posKm),
      afterDriveMin: driveMin,
      fromPct: floor,
      toPct: ceil,
      chargeMin: cmin,
    });
    chargeMinTotal += cmin + TRIP_DEFAULTS.stopOverheadMin;
    soc = ceil;
    if (stops.length > 8) return null;
  }
  const overheadMin = stops.length * TRIP_DEFAULTS.stopOverheadMin;
  return {
    feasible: true,
    distanceKm,
    stops,
    driveMin,
    chargeMin: chargeMinTotal - overheadMin,
    overheadMin,
    totalMin: driveMin + chargeMinTotal,
    arrivalPct: clamp(soc, 0, 100),
    strategy: "",
  };
}

/** วางแผนเดินทางไกลจากแบตเต็ม: เลือกนโยบายจอดชาร์จที่ทำให้เวลารวมน้อยสุด */
export function planTrip(distanceKm: number, opts: TripOptions = {}): TripPlan | null {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 3000) return null;
  const merged = {
    kmPerPct: clamp(opts.kmPerPct ?? TRIP_DEFAULTS.kmPerPct, 1.5, 8),
    cruiseKmh: clamp(opts.cruiseKmh ?? TRIP_DEFAULTS.cruiseKmh, 40, 140),
    arriveBufferPct: clamp(opts.arriveBufferPct ?? TRIP_DEFAULTS.arriveBufferPct, 0, 25),
    ambientC: opts.ambientC,
    battTempC: opts.battTempC,
    cabinet: opts.cabinet ?? 180,
    shared: !!opts.shared,
  };

  let best: TripPlan | null = null;
  let minTotal = Infinity;
  const candidates: TripPlan[] = [];
  // stop floor must stay above 10%
  for (let f = 10; f <= 55; f += 2.5) {
    for (let c = f + 10; c <= 100; c += 5) {
      const r = replayPolicy(distanceKm, f, c, merged);
      if (!r) continue;
      candidates.push(r);
      if (r.totalMin < minTotal) minTotal = r.totalMin;
    }
  }
  // among plans within 2 minutes of the fastest, prefer the fewest stops
  for (const r of candidates) {
    if (
      r.totalMin <= minTotal + 2 &&
      (!best || r.stops.length < best.stops.length ||
        (r.stops.length === best.stops.length && r.totalMin < best.totalMin))
    ) {
      best = r;
    }
  }
  if (!best) return null;

  const strategy = best.stops.length === 0
    ? "ไม่ต้องจอดชาร์จ"
    : `${Math.round(best.stops[0].fromPct)}→${Math.ceil(best.stops[0].toPct)}% ×${best.stops.length}`;

  return { ...best, strategy };
}

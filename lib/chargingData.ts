// BYD Dolphin Extended — charging-time model derived from real DC telemetry
// (>=120 kW-class cabinets). Constants come from scripts/build-charging-data.mjs.
//
// Key insight from the data: power is a step function of SOC *and* battery
// temperature, and the pack heats while charging (~HEAT_RATE_C_PER_KWH).
// That heat is why speed at 65% differs between a 10% start and a 55% start,
// so predictions simulate the temperature path instead of using one static curve.
import {
  POWER_CURVES,
  HEAT_RATE_C_PER_KWH,
  KWH_PER_PERCENT,
  AMBIENT_TO_BATT_OFFSET_C,
  SHARED_CAP_KW,
  TIME_CALIBRATION,
} from "./chargingData.generated";

export const BATTERY_CAPACITY_KWH = KWH_PER_PERCENT * 100;
export { SHARED_CAP_KW };

const SIM_STEP = 0.2; // % SOC per simulation step

type Band = keyof typeof POWER_CURVES;

export interface ChargeScenario {
  /** ambient (outside) temperature in °C; used to estimate battery temp at plug-in */
  ambientC?: number;
  /** explicit battery temperature at plug-in °C (overrides ambientC estimate) */
  battTempC?: number;
  /** another car is sharing the same cabinet */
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

/** instantaneous kW at an SOC for the given battery temp (and cabinet sharing) */
function powerAt(soc: number, battTempC: number, shared: boolean): number {
  const idx = clamp(Math.floor(soc), 0, 100);
  let kw = POWER_CURVES[bandFor(battTempC)][idx];
  if (shared) kw = Math.min(kw, SHARED_CAP_KW);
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
  shared: boolean
): SimResult {
  let minutes = 0;
  let kwh = 0;
  const trace: TracePoint[] = [];
  for (let p = from; p < to - 1e-9; p += SIM_STEP) {
    const stepPct = Math.min(SIM_STEP, to - p);
    const kw = powerAt(p, tStart + heatRate * kwh, shared);
    minutes += ((KWH_PER_PERCENT * stepPct) / kw) * 60;
    kwh += (KWH_PER_PERCENT * stepPct);

    const nextMark = Math.floor(p / 1) !== Math.floor((p + stepPct) / 1);
    if (nextMark || p === from) {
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
  const shared = !!scenario.shared;

  const slow = simulate(f, t, tStart, HEAT_RATE_C_PER_KWH.p75, shared); // heats fast -> longer
  const mid = simulate(f, t, tStart, HEAT_RATE_C_PER_KWH.p50, shared);
  const fast = simulate(f, t, tStart, HEAT_RATE_C_PER_KWH.p25, shared); // stays cool -> shorter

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
  const shared = !!scenario.shared;

  let remaining = minutes / TIME_CALIBRATION;
  let kwh = 0;
  let p = from;
  while (remaining > 0 && p < 100) {
    const kw = powerAt(p, tStart + heat * kwh, shared);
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

/** กำลังไฟ ณ % ปัจจุบัน สำหรับกรณีเสียบใหม่ที่อุณหภูมิตาม scenario */
export function speedAt(percent: number, scenario: ChargeScenario = {}): number {
  return powerAt(clamp(percent, 0, 100), startTemp(scenario), !!scenario.shared);
}

/** trajectory kW ตลอดเส้นทาง 0→100% ตาม scenario (สำหรับกราฟ) */
export function buildChartTrace(scenario: ChargeScenario = {}): TracePoint[] {
  const { trace } = simulate(0, 100, startTemp(scenario), HEAT_RATE_C_PER_KWH.p50, !!scenario.shared);
  // ensure both endpoints exist exactly once at clean integers
  const out = new Map<number, TracePoint>();
  for (const pt of trace) out.set(pt.percent, pt);
  return Array.from({ length: 101 }, (_, i) => ({ percent: i, kw: out.get(i)?.kw ?? powerAt(i, startTemp(scenario), !!scenario.shared) }));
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
  stopOverheadMin: 3, // exit, plug-in, pay, re-enter
  arriveBufferPct: 6, // arrive with at least this much left
};

export interface TripStop {
  order: number;
  /** cumulative km where the stop happens */
  atKm: number;
  /** driving minutes accumulated before this stop */
  afterDriveMin: number;
  fromPct: number;
  toPct: number;
  chargeMin: number;
}

export interface TripPlan {
  feasible: boolean;
  distanceKm: number;
  stops: TripStop[];
  driveMin: number;
  chargeMin: number;
  overheadMin: number;
  totalMin: number;
  arrivalPct: number;
  strategy: string;
}

export interface TripOptions extends ChargeScenario {
  kmPerPct?: number;
  cruiseKmh?: number;
}

function chargeMinutes(fromPct: number, toPct: number, scenario: ChargeScenario): number {
  const tStart = startTemp(scenario);
  return simulate(fromPct, toPct, tStart, HEAT_RATE_C_PER_KWH.p50, !!scenario.shared).minutes;
}

function replayPolicy(
  distanceKm: number,
  floor: number,
  ceil: number,
  opts: Required<Pick<TripOptions, "kmPerPct" | "cruiseKmh">> & ChargeScenario
): TripPlan | null {
  const { kmPerPct, cruiseKmh } = opts;
  let soc = 100;
  let posKm = 0;
  let driveMin = 0;
  let chargeMinTotal = 0;
  const stops: TripStop[] = [];

  while (true) {
    const maxDriveKm = (soc - TRIP_DEFAULTS.arriveBufferPct) * kmPerPct;
    if (posKm + maxDriveKm >= distanceKm) {
      // final leg straight to destination
      const legKm = distanceKm - posKm;
      driveMin += legKm / cruiseKmh * 60;
      posKm = distanceKm;
      soc -= legKm / kmPerPct;
      break;
    }
    // drive this leg; stop early if the destination falls inside it
    const legStartSoc = soc;
    const legKm = (soc - floor) * kmPerPct;
    if (legKm >= distanceKm - posKm) {
      const drivenKm = distanceKm - posKm;
      driveMin += drivenKm / cruiseKmh * 60;
      posKm = distanceKm;
      soc = legStartSoc - drivenKm / kmPerPct;
      break;
    }
    driveMin += legKm / cruiseKmh * 60;
    posKm += legKm;

    const cmin = chargeMinutes(floor, ceil, opts);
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
    arrivalPct: Math.max(0, Math.min(100, soc)),
    strategy: "",
  };
}

/** วางแผนเดินทางไกลจากแบตเต็ม: เลือกนโยบายจอดชาร์จที่ทำให้เวลารวมน้อยสุด */
export function planTrip(distanceKm: number, opts: TripOptions = {}): TripPlan | null {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 3000) return null;
  const merged = {
    kmPerPct: opts.kmPerPct ?? TRIP_DEFAULTS.kmPerPct,
    cruiseKmh: opts.cruiseKmh ?? TRIP_DEFAULTS.cruiseKmh,
    ambientC: opts.ambientC,
    battTempC: opts.battTempC,
    shared: opts.shared,
  };

  let best: TripPlan | null = null;
  for (let f = 5; f <= 55; f += 2.5) {
    for (let c = f + 10; c <= 100; c += 5) {
      const r = replayPolicy(distanceKm, f, c, merged);
      if (r && (!best || r.totalMin < best.totalMin)) best = r;
    }
  }
  if (!best) return null;

  const strategy = best.stops.length === 0
    ? "ไม่ต้องจอดชาร์จ"
    : `${Math.round(best.stops[0].fromPct)}→${Math.ceil(best.stops[0].toPct)}% ×${best.stops.length}`;

  return { ...best, strategy };
}


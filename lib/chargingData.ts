// BYD Dolphin Extended — ความเร็วชาร์จเฉลี่ย (kW) ต่อ %
export const chargingSpeed: Record<number, number> = {
  0: 83.40,  1: 83.80,  2: 84.00,  3: 84.20,  4: 84.30,  5: 84.40,
  6: 84.50,  7: 84.70,  8: 84.60,  9: 84.40, 10: 83.40, 11: 83.40,
  12: 83.80, 13: 84.00, 14: 84.20, 15: 84.30, 16: 84.40, 17: 84.50,
  18: 84.70, 19: 84.60, 20: 84.40, 21: 84.40, 22: 84.50, 23: 84.30,
  24: 84.30, 25: 84.20, 26: 84.20, 27: 83.20, 28: 83.45, 29: 83.65,
  30: 84.17, 31: 84.50, 32: 84.47, 33: 85.07, 34: 85.20, 35: 85.03,
  36: 82.70, 37: 82.65, 38: 85.43, 39: 85.58, 40: 85.55, 41: 85.58,
  42: 84.53, 43: 83.55, 44: 83.60, 45: 83.65, 46: 83.68, 47: 83.65,
  48: 83.83, 49: 83.83, 50: 83.73, 51: 83.55, 52: 78.53, 53: 76.80,
  54: 76.78, 55: 76.73, 56: 82.23, 57: 76.35, 58: 76.60, 59: 76.53,
  60: 76.58, 61: 76.65, 62: 76.68, 63: 76.78, 64: 77.08, 65: 76.25,
  66: 57.63, 67: 57.88, 68: 58.05, 69: 58.05, 70: 58.03, 71: 58.08,
  72: 58.08, 73: 58.08, 74: 57.93, 75: 57.85, 76: 57.88, 77: 57.93,
  78: 58.08, 79: 58.08, 80: 58.03, 81: 58.10, 82: 58.23, 83: 58.28,
  84: 58.33, 85: 44.23, 86: 32.13, 87: 32.25, 88: 32.25, 89: 32.30,
  90: 32.38, 91: 32.48, 92: 32.58, 93: 32.70, 94: 33.13, 95: 33.15,
  96: 33.37, 97: 33.67, 98: 16.37, 99: 11.83, 100: 8.97,
};

// BYD Dolphin Extended battery capacity (usable)
export const BATTERY_CAPACITY_KWH = 60.48;

// kWh per 1%
const KWH_PER_PERCENT = BATTERY_CAPACITY_KWH / 100;

/**
 * คำนวณเวลาชาร์จจาก % เริ่มต้น ถึง % เป้าหมาย
 * @returns เวลาในหน่วยนาที
 */
export function calcTimeFromPercent(
  from: number,
  to: number = 100
): number {
  const start = Math.floor(Math.max(0, Math.min(from, 99)));
  const end = Math.floor(Math.max(start, Math.min(to, 100)));
  let totalMinutes = 0;
  for (let p = start; p < end; p++) {
    const speed = chargingSpeed[p] ?? 50;
    totalMinutes += (KWH_PER_PERCENT / speed) * 60;
  }
  return totalMinutes;
}

/**
 * คำนวณ % ที่จะได้หลังจากชาร์จ X นาที
 */
export function calcPercentFromTime(
  currentPercent: number,
  minutes: number
): number {
  let remaining = minutes;
  let p = Math.floor(Math.max(0, Math.min(currentPercent, 99)));

  while (remaining > 0 && p < 100) {
    const speed = chargingSpeed[p] ?? 50;
    const timeForOne = (KWH_PER_PERCENT / speed) * 60;
    if (remaining >= timeForOne) {
      remaining -= timeForOne;
      p++;
    } else {
      p += remaining / timeForOne;
      remaining = 0;
    }
  }

  return Math.min(Math.round(p * 10) / 10, 100);
}

/** แปลงนาทีเป็น ชม. นาที */
export function formatMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (h === 0) return `${m} นาที`;
  if (m === 0) return `${h} ชั่วโมง`;
  return `${h} ชั่วโมง ${m} นาที`;
}

/** ข้อมูลสำหรับกราฟ */
export const chartData = Object.entries(chargingSpeed).map(([pct, kw]) => ({
  percent: Number(pct),
  kw: kw,
}));

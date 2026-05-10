// BYD Dolphin Extended — ความเร็วชาร์จเฉลี่ย (kW) ต่อ %
export const chargingSpeed: Record<number, number> = {
   0: 84.20,  1: 84.30,  2: 84.40,  3: 84.50,  4: 84.70,  5: 84.60,
   6: 84.40,  7: 84.40,  8: 84.50,  9: 84.30, 10: 83.85, 11: 84.00,
  12: 84.00, 13: 84.20, 14: 84.30, 15: 84.40, 16: 84.50, 17: 84.70,
  18: 84.60, 19: 84.40, 20: 84.40, 21: 84.50, 22: 84.30, 23: 84.30,
  24: 84.20, 25: 83.20, 26: 83.20, 27: 83.45, 28: 83.65, 29: 83.20,
  30: 83.60, 31: 83.20, 32: 83.20, 33: 82.90, 34: 84.00, 35: 79.20,
  36: 79.15, 37: 83.40, 38: 83.40, 39: 83.40, 40: 83.40, 41: 79.40,
  42: 75.30, 43: 75.30, 44: 75.20, 45: 75.10, 46: 75.00, 47: 75.20,
  48: 75.20, 49: 74.80, 50: 74.80, 51: 66.20, 52: 55.05, 53: 55.00,
  54: 55.05, 55: 55.25, 56: 53.00, 57: 50.60, 58: 50.55, 59: 50.50,
  60: 50.50, 61: 50.50, 62: 50.45, 63: 50.60, 64: 52.50, 65: 56.00,
  66: 56.50, 67: 57.10, 68: 57.10, 69: 57.30, 70: 57.55, 71: 57.50,
  72: 57.55, 73: 57.60, 74: 57.60, 75: 57.60, 76: 57.65, 77: 57.75,
  78: 57.85, 79: 57.90, 80: 57.90, 81: 58.00, 82: 58.15, 83: 58.20,
  84: 38.05, 85: 31.85, 86: 32.05, 87: 32.10, 88: 32.10, 89: 32.20,
  90: 32.40, 91: 32.45, 92: 32.55, 93: 32.90, 94: 33.20, 95: 33.10,
  96: 33.80, 97: 16.50, 98: 16.25, 99:  9.00, 100:  9.00,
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

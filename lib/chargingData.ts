// BYD Dolphin Extended — ความเร็วชาร์จเฉลี่ย (kW) ต่อ %
export const chargingSpeed: Record<number, number> = {
  0: 84.5, 1: 84.8, 2: 85.3, 3: 85.6, 4: 85.7, 5: 85.5,
  6: 85.4, 7: 86.0, 8: 86.1, 9: 84.5, 10: 84.8, 11: 85.3,
  12: 85.6, 13: 85.7, 14: 85.5, 15: 85.4, 16: 86.0, 17: 86.1,
  18: 86.1, 19: 86.2, 20: 86.2, 21: 85.3, 22: 85.6, 23: 85.7,
  24: 85.5, 25: 85.4, 26: 86.0, 27: 86.1, 28: 86.1, 29: 86.2,
  30: 86.2, 31: 86.3, 32: 86.4, 33: 86.4, 34: 86.5, 35: 86.5,
  36: 86.4, 37: 86.5, 38: 86.6, 39: 86.6, 40: 86.6, 41: 86.6,
  42: 84.6, 43: 71.1, 44: 54.9, 45: 50.0, 46: 50.0, 47: 50.0,
  48: 50.0, 49: 50.2, 50: 50.3, 51: 50.3, 52: 50.3, 53: 50.3,
  54: 50.3, 55: 50.4, 56: 50.4, 57: 50.4, 58: 57.2, 59: 59.0,
  60: 62.0, 61: 69.9, 62: 73.7, 63: 79.5, 64: 71.3, 65: 54.8,
  66: 54.3, 67: 54.1, 68: 54.4, 69: 55.0, 70: 55.1, 71: 55.3,
  72: 55.5, 73: 55.8, 74: 55.9, 75: 56.9, 76: 57.4, 77: 57.7,
  78: 57.7, 79: 57.5, 80: 55.4, 81: 57.9, 82: 57.9, 83: 58.0,
  84: 48.7, 85: 31.8, 86: 32.0, 87: 32.2, 88: 32.2, 89: 32.3,
  90: 32.3, 91: 32.4, 92: 32.5, 93: 32.7, 94: 32.6, 95: 31.1,
  96: 24.4, 97: 21.5, 98: 16.0, 99: 11.8, 100: 9.0,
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

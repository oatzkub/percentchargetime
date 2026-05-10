// BYD Dolphin Extended — ความเร็วชาร์จเฉลี่ย (kW) ต่อ %
export const chargingSpeed: Record<number, number> = {
  0: 84.5, 1: 84.8, 2: 85.3, 3: 85.6, 4: 85.7, 5: 85.5,
  6: 85.4, 7: 86.0, 8: 86.1, 9: 84.5, 10: 84.8, 11: 85.3,
  12: 85.6, 13: 85.7, 14: 85.5, 15: 85.4, 16: 86.0, 17: 86.1,
  18: 86.1, 19: 86.2, 20: 86.2, 21: 85.3, 22: 85.6, 23: 85.7,
  24: 85.5, 25: 85.4, 26: 86.0, 27: 86.1, 28: 86.1, 29: 86.2,
  30: 84.7, 31: 84.9, 32: 85.0, 33: 85.4, 34: 85.5, 35: 85.9,
  36: 85.5, 37: 85.5, 38: 86.2, 39: 86.4, 40: 86.4, 41: 86.4,
  42: 85.8, 43: 82.5, 44: 78.5, 45: 77.3, 46: 77.4, 47: 77.4,
  48: 77.5, 49: 77.6, 50: 77.6, 51: 77.4, 52: 74.5, 53: 74.6,
  54: 74.6, 55: 74.5, 56: 76.2, 57: 74.0, 58: 76.0, 59: 76.4,
  60: 77.1, 61: 79.2, 62: 80.2, 63: 81.6, 64: 79.6, 65: 73.0,
  66: 57.0, 67: 57.1, 68: 57.2, 69: 57.4, 70: 57.4, 71: 57.5,
  72: 57.6, 73: 57.6, 74: 57.5, 75: 57.6, 76: 57.8, 77: 57.9,
  78: 58.0, 79: 58.0, 80: 57.4, 81: 58.1, 82: 58.2, 83: 58.2,
  84: 55.9, 85: 42.0, 86: 32.1, 87: 32.3, 88: 32.3, 89: 32.3,
  90: 32.4, 91: 32.5, 92: 32.6, 93: 32.7, 94: 33.1, 95: 32.7,
  96: 31.1, 97: 30.6, 98: 20.7, 99: 11.8, 100: 9.0,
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

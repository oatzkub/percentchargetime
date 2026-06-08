// BYD Dolphin Extended — ความเร็วชาร์จเฉลี่ย (kW) ต่อ %
export const chargingSpeed: Record<number, number> = {
   0: 84.20,  1: 84.30,  2: 84.40,  3: 84.50,  4: 84.70,  5: 84.60,
   6: 84.40,  7: 84.40,  8: 84.50,  9: 84.30, 10: 87.60, 11: 87.80,
  12: 87.60, 13: 87.80, 14: 87.60, 15: 87.80, 16: 87.80, 17: 87.60,
  18: 87.80, 19: 87.80, 20: 88.00, 21: 88.00, 22: 88.00, 23: 88.00,
  24: 87.90, 25: 87.90, 26: 87.80, 27: 87.70, 28: 87.60, 29: 87.50,
  30: 87.30, 31: 87.20, 32: 87.20, 33: 87.20, 34: 87.20, 35: 87.10,
  36: 87.10, 37: 87.10, 38: 87.10, 39: 87.10, 40: 87.10, 41: 87.00,
  42: 87.00, 43: 86.90, 44: 86.90, 45: 86.70, 46: 86.40, 47: 84.80,
  48: 82.60, 49: 79.90, 50: 70.70, 51: 73.70, 52: 71.40, 53: 69.40,
  54: 67.60, 55: 66.00, 56: 64.80, 57: 63.60, 58: 62.70, 59: 61.90,
  60: 61.20, 61: 60.50, 62: 59.90, 63: 59.20, 64: 58.40, 65: 57.40,
  66: 56.40, 67: 55.40, 68: 54.30, 69: 53.10, 70: 51.80, 71: 50.80,
  72: 49.80, 73: 48.80, 74: 47.90, 75: 46.80, 76: 45.80, 77: 44.70,
  78: 43.00, 79: 39.50, 80: 35.70, 81: 34.40, 82: 33.40, 83: 32.40,
  84: 31.40, 85: 30.60, 86: 29.80, 87: 29.10, 88: 28.40, 89: 27.70,
  90: 27.00, 91: 26.20, 92: 25.40, 93: 24.50, 94: 23.50, 95: 22.60,
  96: 20.00, 97: 16.50, 98: 16.50, 99: 11.40, 100: 8.80,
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

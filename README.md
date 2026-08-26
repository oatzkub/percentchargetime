# ⚡ BYD Dolphin Extended — Charging Calculator

คำนวณเวลาชาร์จ DC Fast Charging · วางแผนทริปไกล สำหรับ **BYD Dolphin Extended**
โมเดลทั้งหมด derive จาก **telemetry จริง** (การชาร์จ 20 เซสชันบนตู้ ≥120kW + เส้นทางขับ 547 เที่ยว) — back-test ผิดพลาดเฉลี่ย ~6%

## ✨ ฟีเจอร์

- **% → เวลา** — กรอก % ปัจจุบัน/เป้าหมาย ได้เวลาพร้อมช่วง min–max
- **เวลา → %** — ชาร์จ X นาทีแล้วจะได้กี่ %
- **🛣 ทริปไกล** — ใส่ระยะทาง ได้จุดจอดชาร์จ + เวลารวมที่น้อยที่สุด พร้อม timeline SOC
- 🌡 **ปรับตามอุณหภูมิ** — auto ดึง Feel-Like จาก Open-Meteo (geolocation) หรือกรอกเอง
- ⚡ **เลือกตู้ 180+kW / 120kW** + โหมดแชร์ตู้ (physics: 180 แชร์ยังเต็ม ~88 kW, 120 แชร์เหลือ ~58 kW)
- ⚙️ **Auto-adjust ประหยัดหวา** — เปลี่ยนความเร็วครุยส์แล้ว กม./% ขยับตามเส้นโค้งจริง `kWh/100กม. ≈ 14.95 + 2.75×10⁻⁴·v²` (fit จาก trips) โดยยึด anchor เลขที่ผู้ใช้ยืนยันเอาไว้

## 🧠 โมเดล (ทำไมมันแม่น)

พลังงานที่รถกินเป็น **ฟังก์ชันขั้นบันไดของ SOC × อุณหภูมิแบต**:

| เงื่อนไข | กำลัง |
|---|---|
| แบต <41°C, SOC ≤~62% | ~86–88 kW |
| 41–45°C | คง shelf สูงถึง ~65% แล้วลง 57 kW |
| ≥45°C | ตกเหลือ ~50 kW |
| SOC 85%+ / 96%+ | ~32 / ~19 kW |

- แบต**ร้อนขึ้นระหว่างชาร์จ** ~0.24°C/kWh (net หลังหักระบบหล่อเย็น) — นี่คือเหตุผลที่ "ชาร์จจาก 10% ผ่าน 65% ช้ากว่าเสียบที่ 55% แล้วชาร์จผ่าน 65%"
- ขับครุยส์ทางไกลแบตแทบคงที่ (median 0°C/ชม. จาก trips จริง) · แบตที่ร้อนจะคายลง ~0.3/h เข้าหา baseline
- ประสิทธิภาพจริง 0.6432 kWh/% (จากพลังงานจ่ายจริง ÷ dSOC) + calibration ×1.147 จาก wall-clock ของ session จริง

ตัวเลขทั้งหมดอยู่ใน `lib/chargingData.generated.ts`

## 🔄 Regenerate โมเดลจากข้อมูลใหม่

ใส่ CSV export ใหม่ใน `ChargeData/` แล้วรัน:

```bash
node scripts/build-charging-data.mjs
```

จะได้ `lib/chargingData.generated.ts` ใหม่ + รายงาน back-test (MAPE) — commit ไฟล์ที่ generate แล้ว push ได้เลย (แอปเป็น static ไม่อ่าน CSV ตอน runtime)

## 💻 รันในเครื่อง

```bash
npm install
npm run dev
# เปิด http://localhost:3000
```

## 🚀 Deploy บน Vercel

1. Push ขึ้น GitHub
2. [vercel.com](https://vercel.com) → Add New Project → เลือก repo → Deploy (detect Next.js อัตโนมัติ)
3. ทุกครั้งที่ `git push` จะ deploy อัตโนมัติ

## 🛠 Tech Stack

| | |
|---|---|
| Framework | Next.js 16 (App Router, static export-friendly) |
| Styling | Tailwind CSS |
| Chart | Recharts |
| Language | TypeScript |
| Weather | Open-Meteo (free, no key) |
| Deploy | Vercel |

## 📁 โครงสร้างสำคัญ

```
ChargeData/                     # CSV telemetry ดิบ (charging sessions)
lib/chargingData.generated.ts   # ค่าคงที่จาก data (auto-generated, ห้ามแก้มือ)
lib/chargingData.ts             # simulator + trip planner
scripts/build-charging-data.mjs # สคริปต์ derive โมเดล + back-test
components/Calculator.tsx       # UI ทั้งหมด (3 tabs)
```

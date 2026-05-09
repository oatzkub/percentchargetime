# ⚡ BYD Dolphin Extended — Charging Calculator

คำนวณเวลาชาร์จ DC Fast Charging สำหรับ **BYD Dolphin Extended 60.48 kWh**

- 🔋 กรอก % ปัจจุบัน → แสดงเวลาชาร์จ
- ⏱ กรอกเวลา → แสดง % ที่จะได้
- 📈 กราฟความเร็วชาร์จแบบ real-time

---

## 🚀 Deploy บน Vercel ผ่าน GitHub (Windows)

### ขั้นตอนที่ 1 — สร้าง GitHub Repository

1. ไปที่ [github.com](https://github.com) → **New repository**
2. ตั้งชื่อ: `byd-dolphin-charger`
3. เลือก **Public** หรือ **Private**
4. **อย่า** ติ๊ก "Add README" (เพราะเรามีแล้ว)
5. กด **Create repository**

### ขั้นตอนที่ 2 — Push โค้ดขึ้น GitHub

เปิด **Command Prompt** หรือ **PowerShell** แล้วรันคำสั่งเหล่านี้:

```bash
# เข้าไปในโฟลเดอร์โปรเจกต์
cd byd-dolphin-charger

# เริ่ม Git
git init
git add .
git commit -m "feat: initial BYD Dolphin charging calculator"

# เชื่อมต่อกับ GitHub (แทนที่ YOUR_USERNAME ด้วย username ของคุณ)
git remote add origin https://github.com/YOUR_USERNAME/byd-dolphin-charger.git
git branch -M main
git push -u origin main
```

### ขั้นตอนที่ 3 — Deploy บน Vercel

1. ไปที่ [vercel.com](https://vercel.com) → **Sign in with GitHub**
2. กด **Add New Project**
3. เลือก repository `byd-dolphin-charger`
4. Vercel จะ detect Next.js อัตโนมัติ — กด **Deploy**
5. รอประมาณ 1-2 นาที ✅

> **หมายเหตุ:** ทุกครั้งที่ `git push` โค้ดจะ deploy อัตโนมัติ

---

## 💻 รันในเครื่อง

```bash
npm install
npm run dev
# เปิด http://localhost:3000
```

## 🛠 Tech Stack

| | |
|---|---|
| Framework | Next.js 14 (App Router) |
| Styling | Tailwind CSS |
| Chart | Recharts |
| Language | TypeScript |
| Deploy | Vercel |

## 📊 ข้อมูลชาร์จ

ข้อมูลอ้างอิงจากการวัดความเร็วชาร์จจริงของ BYD Dolphin Extended  
ความแม่นยำขึ้นอยู่กับอุณหภูมิ สายชาร์จ และสภาพแบตเตอรี่

"use client";

import { useState, useCallback, useMemo, useRef, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  calcTimeFromPercent,
  calcPercentFromTime,
  formatMinutes,
  speedAt,
  buildChartTrace,
  planTrip,
  scaleEfficiencyForSpeed,
  TRIP_DEFAULTS,
  type ChargeScenario,
  type TripPlan,
} from "@/lib/chargingData";

const ChargingChart = dynamic(() => import("./ChargingChart"), { ssr: false });

type Tab = "percent-to-time" | "time-to-percent" | "trip";
type GeoStatus = "idle" | "loading" | "ok" | "error";

function BatteryIcon({ percent }: { percent: number }) {
  const zones = [
    { threshold: 20, color: "#ef4444" },
    { threshold: 50, color: "#f59e0b" },
    { threshold: 80, color: "#00d4ff" },
    { threshold: 101, color: "#00ff9d" },
  ];
  const color = zones.find((z) => percent < z.threshold)?.color ?? "#00ff9d";
  const fill = Math.max(0, Math.min(100, percent));

  return (
    <div className="flex flex-col items-center gap-2">
      <svg viewBox="0 0 60 100" width={52} height={88}>
        <rect x={18} y={0} width={24} height={8} rx={4} fill={color} opacity={0.7} />
        <rect x={2} y={8} width={56} height={90} rx={8} fill="none" stroke={color} strokeWidth={2.5} opacity={0.4} />
        <rect
          x={5}
          y={8 + (82 * (100 - fill)) / 100}
          width={50}
          height={(82 * fill) / 100}
          rx={6}
          fill={color}
          opacity={0.85}
          style={{ transition: "all 0.6s cubic-bezier(.4,0,.2,1)" }}
        />
        <text
          x={30}
          y={62}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="white"
          fontFamily="Oxanium"
          fontWeight="700"
          fontSize={fill < 100 ? "17" : "13"}
        >
          {Math.round(fill)}%
        </text>
      </svg>
      <p className="font-oxanium text-xs" style={{ color }}>
        {fill <= 20 ? "แบตต่ำ" : fill <= 50 ? "ปานกลาง" : fill <= 80 ? "ดี" : "เต็ม"}
      </p>
    </div>
  );
}

function SpeedBadge({ percent, scenario }: { percent: number; scenario: ChargeScenario }) {
  const kw = speedAt(percent, scenario);
  return (
    <div className="flex items-center gap-1.5 bg-navy-700/60 border border-cyan-400/20 rounded-full px-3 py-1">
      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
      <span className="font-oxanium text-cyan-300 text-xs font-semibold">
        {kw.toFixed(1)} kW
      </span>
      <span className="font-sarabun text-slate-400 text-xs">ณ % นี้</span>
    </div>
  );
}

interface TimelineSeg {
  type: "drive" | "charge";
  from: number;
  to: number;
  min: number;
}

function TripTimeline({ plan }: { plan: TripPlan }) {
  const segs: TimelineSeg[] = [];
  let soc = 100;
  let prevDrive = 0;
  for (const s of plan.stops) {
    segs.push({ type: "drive", from: soc, to: s.fromPct, min: s.afterDriveMin - prevDrive });
    segs.push({ type: "charge", from: s.fromPct, to: s.toPct, min: s.chargeMin });
    prevDrive = s.afterDriveMin;
    soc = s.toPct;
  }
  if (plan.driveMin > prevDrive || soc > plan.arrivalPct) {
    segs.push({ type: "drive", from: soc, to: plan.arrivalPct, min: Math.max(0, plan.driveMin - prevDrive) });
  }
  const total = Math.max(1, plan.totalMin);

  return (
    <div className="space-y-1.5">
      <div className="flex h-10 rounded-xl overflow-hidden border border-white/10 gap-px">
        {segs.map((sg, i) => (
          <div
            key={i}
            title={`${sg.type === "drive" ? "ขับ" : "ชาร์จ"} ${Math.round(sg.from)}→${Math.round(sg.to)}% · ${formatMinutes(sg.min)}`}
            style={{ width: `${Math.max(4, (sg.min / total) * 100)}%` }}
            className={`flex flex-col items-center justify-center leading-none ${
              sg.type === "charge"
                ? "bg-violet-400/35"
                : "bg-gradient-to-b from-cyan-400/25 to-navy-700/60"
            }`}
          >
            <span className="font-oxanium text-[10px] text-white/90 whitespace-nowrap overflow-hidden">
              {sg.type === "charge" && "⚡"}
              {Math.round(sg.from)}→{Math.round(sg.to)}%
            </span>
            <span className="font-sarabun text-[9px] text-slate-300 whitespace-nowrap overflow-hidden">
              {formatMinutes(sg.min)}
            </span>
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-4 font-sarabun text-[10px] text-slate-500">
        <span>▬ ขับ (ลดลง)</span>
        <span className="text-violet-300">⚡ จอดชาร์จ (เพิ่มขึ้น)</span>
      </div>
    </div>
  );
}

function TripField({
  label,
  unit,
  value,
  onChange,
  step,
  min,
  max,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  step?: string;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block min-w-0 cursor-text">
      <span className="block font-sarabun text-[10px] leading-tight text-slate-500 mb-1 truncate">
        {label}
      </span>
      <div className="flex items-center bg-navy-700/60 border border-white/10 rounded-xl px-1.5 py-2 gap-0.5 focus-within:border-cyan-400/50 transition-colors">
        <input
          aria-label={label}
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent text-center font-oxanium text-base text-white outline-none"
        />
        <span className="font-sarabun text-[9px] text-slate-500 whitespace-nowrap shrink-0">
          {unit}
        </span>
      </div>
    </label>
  );
}

function EfficiencyBar({ effKmPerPct, cruise }: { effKmPerPct: number; cruise: number }) {
  const fullRange = effKmPerPct * 100;
  const kwh100 = 64.32 / effKmPerPct;
  const hoursFull = fullRange / cruise;

  // brief highlight whenever the numbers move (auto-adjust or manual edit)
  const prevRef = useRef(fullRange.toFixed(2));
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    const cur = fullRange.toFixed(2);
    if (cur !== prevRef.current) {
      prevRef.current = cur;
      setFlash(true);
      const id = setTimeout(() => setFlash(false), 700);
      return () => clearTimeout(id);
    }
  }, [fullRange]);

  return (
    <div
      className={`flex items-center justify-between rounded-xl px-3 py-2 border transition-all duration-500 ${
        flash
          ? "border-cyan-400/50 bg-cyan-400/10"
          : "border-white/5 bg-navy-900/60"
      }`}
    >
      <span className="font-sarabun text-[11px] text-slate-400">
        เต็มแบตวิ่งได้{" "}
        <b className="text-cyan-300 font-oxanium">{fullRange.toFixed(0)} กม.</b>
      </span>
      <span className="font-sarabun text-[11px] text-slate-500">
        {kwh100.toFixed(1)} kWh/100กม.
      </span>
      <span className="font-sarabun text-[11px] text-slate-500">
        ~{hoursFull.toFixed(1)} ชม./เต็ม
      </span>
    </div>
  );
}

export default function Calculator() {
  const [tab, setTab] = useState<Tab>("percent-to-time");

  // Tab 1: % → time
  const [currentPct, setCurrentPct] = useState<string>("");
  const [targetPct, setTargetPct] = useState<string>("100");

  // Tab 2: time → %
  const [startPct, setStartPct] = useState<string>("");
  const [hours, setHours] = useState<string>("");
  const [minutes, setMinutes] = useState<string>("");

  // Tab 3: trip
  const [distanceKm, setDistanceKm] = useState<string>("");
  const [cruiseKmh, setCruiseKmh] = useState<string>(String(TRIP_DEFAULTS.cruiseKmh));
  const [kmPerPct, setKmPerPct] = useState<string>(String(TRIP_DEFAULTS.kmPerPct));
  const [arriveBuffer, setArriveBuffer] = useState<string>(String(TRIP_DEFAULTS.arriveBufferPct));
  const [autoEff, setAutoEff] = useState<boolean>(true);
  // user-confirmed calibration point: "my car does `e` km/% at `v` km/h"
  const effPivotRef = useRef({ v: TRIP_DEFAULTS.cruiseKmh, e: TRIP_DEFAULTS.kmPerPct });

  // Scenario
  const [ambientC, setAmbientC] = useState<string>("33");
  const [cabinet, setCabinet] = useState<"180" | "120">("180");
  const [shared, setShared] = useState<boolean>(false);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>("idle");
  const [geoMsg, setGeoMsg] = useState<string>("");

  const numOr = (s: string, d: number) => {
    const n = Number(s);
    return s !== "" && !isNaN(n) ? n : d;
  };

  const scenario: ChargeScenario = useMemo(
    () => ({ ambientC: numOr(ambientC, 33), shared, cabinet: Number(cabinet) as 120 | 180 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ambientC, shared, cabinet]
  );

  const fetchCurrentTemp = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setGeoStatus("error");
      setGeoMsg("เบราว์เซอร์ไม่รองรับ GPS");
      return;
    }
    setGeoStatus("loading");
    setGeoMsg("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(3)}&longitude=${longitude.toFixed(3)}&current=temperature_2m,apparent_temperature`
        )
          .then((r) => r.json())
          .then((j) => {
            const feels = j?.current?.apparent_temperature;
            const actual = j?.current?.temperature_2m;
            if (feels != null) {
              setAmbientC(String(Math.round(feels * 10) / 10));
              setGeoStatus("ok");
              setGeoMsg(`ใช้ Feel-Like ${feels}°C (อากาศจริง ${actual ?? "?"}°C) จากตำแหน่งของคุณ`);
            } else throw new Error("no data");
          })
          .catch(() => {
            setGeoStatus("error");
            setGeoMsg("ดึงอุณหภูมิไม่สำเร็จ ลองกรอกเอง");
          });
      },
      () => {
        setGeoStatus("error");
        setGeoMsg("ไม่อนุญาตตำแหน่งที่ตั้ง กรอกอุณหภูมิเองได้");
      },
      { timeout: 8000 }
    );
  }, []);

  const result1 = useCallback(() => {
    const c = Number(currentPct);
    const t = Number(targetPct);
    if (
      currentPct === "" || targetPct === "" ||
      isNaN(c) || isNaN(t) ||
      c < 0 || c > 100 || t < 0 || t > 100 || c >= t
    ) return null;
    const est = calcTimeFromPercent(c, t, scenario);
    return {
      mins: est.minutes,
      min: est.min,
      max: est.max,
      kwh: est.kwh,
      endTemp: est.endBattTempC,
      formatted: formatMinutes(est.minutes),
      range: `${formatMinutes(est.min)} – ${formatMinutes(est.max)}`,
    };
  }, [currentPct, targetPct, scenario]);

  const result2 = useCallback(() => {
    const s = Number(startPct);
    const h = Number(hours || 0);
    const m = Number(minutes || 0);
    const totalMins = h * 60 + m;
    if (startPct === "" || isNaN(s) || s < 0 || s >= 100 || totalMins <= 0) return null;
    const endPct = calcPercentFromTime(s, totalMins, scenario);
    return { endPct, added: endPct - s };
  }, [startPct, hours, minutes, scenario]);

  const r1 = result1();
  const r2 = result2();

  // Trip planning
  const tripOpts = useMemo(
    () => ({
      ambientC: numOr(ambientC, 33),
      shared,
      cabinet: Number(cabinet) as 120 | 180,
      cruiseKmh: Math.min(140, Math.max(40, numOr(cruiseKmh, TRIP_DEFAULTS.cruiseKmh))),
      kmPerPct: Math.min(8, Math.max(1.5, numOr(kmPerPct, TRIP_DEFAULTS.kmPerPct))),
      arriveBufferPct: Math.min(25, Math.max(0, numOr(arriveBuffer, TRIP_DEFAULTS.arriveBufferPct))),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ambientC, shared, cabinet, cruiseKmh, kmPerPct, arriveBuffer]
  );
  const trip = useMemo(() => {
    const d = Number(distanceKm);
    if (distanceKm === "" || isNaN(d) || d <= 0) return null;
    return planTrip(d, tripOpts);
  }, [distanceKm, tripOpts]);
  const presets = useMemo(
    () =>
      [300, 400, 500, 600, 700, 800, 900, 1000].map((d) => ({ d, p: planTrip(d, tripOpts) })),
    [tripOpts]
  );

  const chartData = useMemo(() => buildChartTrace(scenario), [scenario]);
  const chartPercent =
    tab === "percent-to-time"
      ? currentPct !== "" ? Number(currentPct) : undefined
      : startPct !== "" ? Number(startPct) : undefined;

  return (
    <div className="min-h-screen bg-navy-900 text-white">
      {/* Header */}
      <div className="relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            background:
              "radial-gradient(ellipse at 50% -20%, #00d4ff55 0%, transparent 65%)",
          }}
        />
        <div className="relative px-5 pt-12 pb-6 text-center">
          <div className="inline-flex items-center gap-2 bg-cyan-400/10 border border-cyan-400/25 rounded-full px-3 py-1 mb-4">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
            <span className="font-sarabun text-cyan-300 text-xs tracking-widest uppercase">
              DC Fast Charging · 120kW+
            </span>
          </div>
          <h1 className="font-oxanium font-black text-2xl tracking-tight leading-tight">
            BYD Dolphin
            <br />
            <span
              style={{
                background: "linear-gradient(90deg,#00d4ff,#00ff9d)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Extended
            </span>
          </h1>
          <p className="font-sarabun text-slate-400 text-sm mt-2">
            คำนวณจากการชาร์จจริง 20 เซสชัน (ผิดพลาดเฉลี่ย ~6%)
          </p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="px-4 mb-4">
        <div className="flex bg-navy-700 rounded-2xl p-1 gap-1">
          <button
            onClick={() => setTab("percent-to-time")}
            className={`flex-1 py-2.5 rounded-xl font-sarabun text-xs font-semibold transition-all duration-200 ${
              tab === "percent-to-time"
                ? "bg-cyan-400/20 text-cyan-300 border border-cyan-400/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            % → เวลา
          </button>
          <button
            onClick={() => setTab("time-to-percent")}
            className={`flex-1 py-2.5 rounded-xl font-sarabun text-xs font-semibold transition-all duration-200 ${
              tab === "time-to-percent"
                ? "bg-green-400/20 text-green-300 border border-green-400/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            เวลา → %
          </button>
          <button
            onClick={() => setTab("trip")}
            className={`flex-1 py-2.5 rounded-xl font-sarabun text-xs font-semibold transition-all duration-200 ${
              tab === "trip"
                ? "bg-violet-400/20 text-violet-300 border border-violet-400/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            🛣 ทริปไกล
          </button>
        </div>
      </div>

      {/* Scenario controls */}
      <div className="px-4 mb-4">
        <div className="bg-navy-800 rounded-2xl p-4 border border-white/5 space-y-3">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="font-sarabun text-xs text-slate-400 mb-1 block">
                🌡 อุณหภูมิภายนอก (°C)
              </label>
              <div className="flex items-center bg-navy-700 border border-white/10 rounded-xl px-3 py-2.5 gap-1">
                <input
                  type="number"
                  inputMode="decimal"
                  step={0.5}
                  value={ambientC}
                  onChange={(e) => {
                    setAmbientC(e.target.value);
                    setGeoStatus("idle");
                    setGeoMsg("");
                  }}
                  className="bg-transparent flex-1 font-oxanium text-lg text-white outline-none w-full"
                />
                <span className="font-sarabun text-slate-400 text-xs">°C</span>
              </div>
            </div>
            <button
              onClick={fetchCurrentTemp}
              disabled={geoStatus === "loading"}
              className="bg-cyan-400/15 hover:bg-cyan-400/25 disabled:opacity-50 border border-cyan-400/30 text-cyan-300 font-sarabun text-xs rounded-xl px-3 py-3 transition-colors whitespace-nowrap"
            >
              {geoStatus === "loading" ? "กำลังดึง..." : "ใช้ Feel-Like ตอนนี้"}
            </button>
          </div>
          {geoMsg && (
            <p
              className={`font-sarabun text-[11px] ${
                geoStatus === "error" ? "text-amber-400/80" : "text-green-400/80"
              }`}
            >
              {geoMsg}
            </p>
          )}

          <div>
            <label className="font-sarabun text-xs text-slate-400 mb-1.5 block">
              ⚡ ตู้ที่ใช้
            </label>
            <div className="flex gap-2">
              {([["180", "ตู้ 180+ kW"], ["120", "ตู้ 120 kW"]] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => setCabinet(val)}
                  className={`flex-1 py-2 rounded-xl font-sarabun text-xs font-semibold border transition-colors ${
                    cabinet === val
                      ? "bg-cyan-400/20 text-cyan-300 border-cyan-400/40"
                      : "bg-navy-700/60 text-slate-400 border-white/10 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            role="switch"
            aria-checked={shared}
            onClick={() => setShared((v) => !v)}
            className="flex items-center justify-between w-full gap-3 text-left"
          >
            <span className="font-sarabun text-xs text-slate-300 flex-1">
              🔌 มีรถอื่นแชร์ตู้เดียวกัน
              <span className="block text-slate-500 text-[11px]">
                {cabinet === "120"
                  ? shared
                    ? "หารกัน 2 คัน → เหลือ ~58 kW"
                    : "จอดเดี่ยว ได้เต็มสเปกรถ ~88 kW"
                  : shared
                    ? "180kW หาร 2 คันยังเกินที่รถกิน → ยังได้เต็ม ~88 kW"
                    : "จอดเดี่ยว ได้เต็มสเปกรถ ~88 kW"}
              </span>
            </span>
            <span
              className={`relative inline-block w-11 h-6 rounded-full transition-colors shrink-0 ${
                shared ? "bg-cyan-400/80" : "bg-navy-600"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                  shared ? "translate-x-5" : ""
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="px-4 space-y-4">
        {tab === "percent-to-time" ? (
          <div className="bg-navy-800 rounded-3xl p-5 border border-white/5 space-y-5">
            {/* Battery display */}
            <div className="flex items-center justify-between">
              <div className="flex-1 space-y-4">
                <div>
                  <label className="font-sarabun text-xs text-slate-400 mb-1 block">
                    แบตปัจจุบัน (%)
                  </label>
                  <div className="flex items-center bg-navy-700 border border-white/10 rounded-xl px-4 py-3 gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={99}
                      value={currentPct}
                      onChange={(e) => setCurrentPct(e.target.value)}
                      placeholder="เช่น 20"
                      className="bg-transparent flex-1 font-oxanium text-xl text-white placeholder-slate-600 outline-none w-full"
                    />
                    <span className="font-oxanium text-slate-400 text-lg">%</span>
                  </div>
                </div>
                <div>
                  <label className="font-sarabun text-xs text-slate-400 mb-1 block">
                    ชาร์จถึง (%)
                  </label>
                  <div className="flex items-center bg-navy-700 border border-white/10 rounded-xl px-4 py-3 gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={100}
                      value={targetPct}
                      onChange={(e) => setTargetPct(e.target.value)}
                      placeholder="100"
                      className="bg-transparent flex-1 font-oxanium text-xl text-white placeholder-slate-600 outline-none w-full"
                    />
                    <span className="font-oxanium text-slate-400 text-lg">%</span>
                  </div>
                </div>
              </div>
              <div className="ml-5">
                <BatteryIcon percent={currentPct !== "" ? Number(currentPct) : 0} />
              </div>
            </div>

            {currentPct !== "" && (
              <div className="flex justify-center">
                <SpeedBadge percent={Number(currentPct)} scenario={scenario} />
              </div>
            )}

            {/* Result */}
            {r1 ? (
              <div
                className="rounded-2xl p-4 text-center border"
                style={{
                  background: "linear-gradient(135deg,#00d4ff11,#00ff9d08)",
                  borderColor: "#00d4ff33",
                }}
              >
                <p className="font-sarabun text-slate-400 text-xs mb-1">
                  เวลาชาร์จโดยประมาณ
                </p>
                <p className="font-oxanium text-3xl font-black text-white">
                  {r1.formatted}
                </p>
                <p className="font-sarabun text-xs text-slate-400 mt-1.5">
                  ช่วงประมาณ {r1.range}
                </p>
                <p className="font-sarabun text-xs text-slate-500 mt-1">
                  จาก {currentPct}% → {targetPct}% ({r1.kwh.toFixed(1)} kWh · แบตจบ ~{r1.endTemp.toFixed(0)}°C)
                  {shared && cabinet === "120" && " · แชร์ตู้ 120kW (~58 kW)"}
                  {shared && cabinet === "180" && " · แชร์ตู้ 180kW (ยังเต็ม)"}
                </p>
              </div>
            ) : (
              currentPct !== "" && targetPct !== "" && Number(currentPct) >= Number(targetPct) && (
                <p className="text-center font-sarabun text-red-400 text-sm">
                  % เป้าหมายต้องมากกว่า % ปัจจุบัน
                </p>
              )
            )}
          </div>
        ) : tab === "time-to-percent" ? (
          <div className="bg-navy-800 rounded-3xl p-5 border border-white/5 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex-1 space-y-4">
                <div>
                  <label className="font-sarabun text-xs text-slate-400 mb-1 block">
                    แบตเริ่มต้น (%)
                  </label>
                  <div className="flex items-center bg-navy-700 border border-white/10 rounded-xl px-4 py-3 gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={99}
                      value={startPct}
                      onChange={(e) => setStartPct(e.target.value)}
                      placeholder="เช่น 30"
                      className="bg-transparent flex-1 font-oxanium text-xl text-white placeholder-slate-600 outline-none w-full"
                    />
                    <span className="font-oxanium text-slate-400 text-lg">%</span>
                  </div>
                </div>
                <div>
                  <label className="font-sarabun text-xs text-slate-400 mb-1 block">
                    ชาร์จนานแค่ไหน?
                  </label>
                  <div className="flex gap-2">
                    <div className="flex items-center flex-1 bg-navy-700 border border-white/10 rounded-xl px-3 py-3 gap-1">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={hours}
                        onChange={(e) => setHours(e.target.value)}
                        placeholder="0"
                        className="bg-transparent flex-1 font-oxanium text-xl text-white placeholder-slate-600 outline-none w-full"
                      />
                      <span className="font-sarabun text-slate-400 text-xs">ชม.</span>
                    </div>
                    <div className="flex items-center flex-1 bg-navy-700 border border-white/10 rounded-xl px-3 py-3 gap-1">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={59}
                        value={minutes}
                        onChange={(e) => setMinutes(e.target.value)}
                        placeholder="0"
                        className="bg-transparent flex-1 font-oxanium text-xl text-white placeholder-slate-600 outline-none w-full"
                      />
                      <span className="font-sarabun text-slate-400 text-xs">นาที</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="ml-5">
                <BatteryIcon percent={r2 ? r2.endPct : startPct !== "" ? Number(startPct) : 0} />
              </div>
            </div>

            {startPct !== "" && (
              <div className="flex justify-center">
                <SpeedBadge percent={Number(startPct)} scenario={scenario} />
              </div>
            )}

            {r2 && (
              <div
                className="rounded-2xl p-4 text-center border"
                style={{
                  background: "linear-gradient(135deg,#00ff9d11,#00d4ff08)",
                  borderColor: "#00ff9d33",
                }}
              >
                <p className="font-sarabun text-slate-400 text-xs mb-1">
                  แบตที่จะได้
                </p>
                <p className="font-oxanium text-5xl font-black text-white">
                  {r2.endPct.toFixed(1)}
                  <span className="text-2xl text-green-300">%</span>
                </p>
                <p className="font-sarabun text-xs text-slate-500 mt-1">
                  เพิ่มขึ้น +{r2.added.toFixed(1)}% จาก {startPct}%
                  {shared && cabinet === "120" && " · แชร์ตู้ 120kW (~58 kW)"}
                  {shared && cabinet === "180" && " · แชร์ตู้ 180kW (ยังเต็ม)"}
                </p>
              </div>
            )}
          </div>
        ) : (
          /* ---------------- Trip planner ---------------- */
          <div className="space-y-4">
            <div className="bg-navy-800 rounded-3xl p-5 border border-white/5 space-y-4">
              <div>
                <label className="font-sarabun text-xs text-slate-400 mb-1 block">
                  ระยะทางทั้งหมด (กม.) — เริ่มจากแบต 100%
                </label>
                <div className="flex items-center bg-navy-700 border border-white/10 rounded-xl px-4 py-3 gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={2000}
                    value={distanceKm}
                    onChange={(e) => setDistanceKm(e.target.value)}
                    placeholder="เช่น 500"
                    className="bg-transparent flex-1 font-oxanium text-xl text-white placeholder-slate-600 outline-none w-full"
                  />
                  <span className="font-sarabun text-slate-400 text-sm">กม.</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <TripField
                  label="เร็วเฉลี่ย"
                  unit="กม./ชม."
                  value={cruiseKmh}
                  onChange={(v) => {
                    setCruiseKmh(v);
                    const nv = Number(v);
                    if (
                      !autoEff || v === "" || isNaN(nv) ||
                      nv < 40 || nv > 140 ||
                      nv === effPivotRef.current.v
                    ) return;
                    // auto-adjust efficiency along the real speed curve
                    const next = scaleEfficiencyForSpeed(
                      effPivotRef.current.e,
                      effPivotRef.current.v,
                      nv
                    );
                    setKmPerPct(next.toFixed(2));
                  }}
                  min={40}
                  max={140}
                />
                <TripField
                  label="ประหยัดหวา"
                  unit="กม./%"
                  value={kmPerPct}
                  onChange={(v) => {
                    setKmPerPct(v);
                    // manual edit re-anchors the calibration at current speed
                    const nv = Number(v);
                    const cv = Number(cruiseKmh);
                    if (v === "" || isNaN(nv) || nv < 1.5 || nv > 8) return;
                    if (isNaN(cv) || cv < 40 || cv > 140) return;
                    effPivotRef.current = { v: cv, e: nv };
                  }}
                  step="0.05"
                  min={1}
                  max={8}
                />
                <TripField
                  label="ถึงจุดหมายเหลือ"
                  unit="%"
                  value={arriveBuffer}
                  onChange={setArriveBuffer}
                  min={0}
                  max={25}
                />
              </div>

              {/* auto-adjust toggle */}
              <button
                role="switch"
                aria-checked={autoEff}
                onClick={() => {
                  const next = !autoEff;
                  setAutoEff(next);
                  if (next) {
                    // turning it on re-applies the curve immediately
                    const cv = numOr(cruiseKmh, TRIP_DEFAULTS.cruiseKmh);
                    if (cv !== effPivotRef.current.v) {
                      const adj = scaleEfficiencyForSpeed(
                        effPivotRef.current.e,
                        effPivotRef.current.v,
                        cv
                      );
                      setKmPerPct(adj.toFixed(2));
                    }
                  }
                }}
                className="flex items-center justify-between w-full gap-2 -mt-0.5"
              >
                <span className="font-sarabun text-[10px] text-slate-500 text-left">
                  ⚙️ ปรับกม./% ตามความเร็วอัตโนมัติ
                  <span className="block text-slate-600">
                    {autoEff
                      ? "ยิ่งเร็วยิ่งกินหวา (จาก trips จริง)"
                      : "ปิดอยู่ — แก้ค่าเองทั้งคู่"}
                  </span>
                </span>
                <span
                  className={`relative inline-block w-9 h-5 rounded-full transition-colors shrink-0 ${
                    autoEff ? "bg-cyan-400/80" : "bg-navy-600"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      autoEff ? "translate-x-4" : ""
                    }`}
                  />
                </span>
              </button>

              {/* derived: keeps speed & efficiency visually consistent */}
              {(() => {
                const eff = Math.min(8, Math.max(1.5, numOr(kmPerPct, TRIP_DEFAULTS.kmPerPct)));
                const spd = Math.min(140, Math.max(40, numOr(cruiseKmh, TRIP_DEFAULTS.cruiseKmh)));
                return <EfficiencyBar effKmPerPct={eff} cruise={spd} />;
              })()}

              {trip && trip.feasible ? (
                <div
                  className="rounded-2xl p-4 border space-y-3"
                  style={{
                    background: "linear-gradient(135deg,#a78bfa11,#00d4ff08)",
                    borderColor: "#a78bfa33",
                  }}
                >
                  <div className="text-center">
                    <p className="font-sarabun text-slate-400 text-xs mb-1">
                      เวลาเดินทางรวม (ขับ + ชาร์จ)
                    </p>
                    <p className="font-oxanium text-3xl font-black text-white">
                      {formatMinutes(trip.totalMin)}
                    </p>
                    <p className="font-sarabun text-xs text-slate-500 mt-1">
                      ขับ {formatMinutes(trip.driveMin)} · จอดชาร์จ{" "}
                      {trip.stops.length === 0
                        ? "0"
                        : formatMinutes(trip.chargeMin + trip.overheadMin)}{" "}
                      · ถึงปลายทางเหลือ ~{trip.arrivalPct.toFixed(0)}%
                    </p>
                  </div>

                  <TripTimeline plan={trip} />

                  {trip.stops.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {trip.stops.map((s) => (
                        <div
                          key={s.order}
                          className="flex items-center gap-3 bg-navy-800/70 rounded-xl px-3 py-2.5 border border-white/5"
                        >
                          <span className="font-oxanium text-violet-300 font-bold text-lg w-6 text-center shrink-0">
                            {s.order}
                          </span>
                          <div className="flex-1 font-sarabun text-xs text-slate-300 leading-relaxed">
                            <span className="text-white font-semibold">
                              กม.ที่ ~{s.atKm}
                            </span>{" "}
                            (ขับมาแล้ว {formatMinutes(s.afterDriveMin)})
                            <br />
                            <span className="text-cyan-300">
                              ชาร์จ {Math.round(s.fromPct)}% → {Math.round(s.toPct)}%
                            </span>{" "}
                            ≈ {formatMinutes(s.chargeMin)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="font-sarabun text-[11px] text-slate-500 text-center">
                    กลยุทธ์: {trip.strategy} · สมมติตู้อยู่บนเส้นทาง + overhead{" "}
                    {TRIP_DEFAULTS.stopOverheadMin} นาที/จอด
                    {shared && cabinet === "120" && " · ตู้ 120kW โหมดแชร์ (~58 kW)"}
                  </p>
                </div>
              ) : distanceKm !== "" ? (
                <p className="text-center font-sarabun text-red-400 text-sm">
                  ไม่สามารถวางแผนได้ด้วยพารามิเตอร์นี้ (ระยะไกล/กินหวาเกิน)
                </p>
              ) : null}

              {/* Preset strategy table 300-1000 km */}
              <div className="pt-1">
                <p className="font-sarabun text-xs text-slate-400 mb-2">
                  กลยุทธ์แนะนำ 300–1,000 กม. (ตามเงื่อนไขปัจจุบัน)
                </p>
                <div className="rounded-xl border border-white/5 overflow-hidden">
                  {presets.map(({ d, p }, i) => {
                    const entered = Number(distanceKm);
                    const active =
                      distanceKm !== "" && !isNaN(entered) && p &&
                      Math.abs(d - entered) <= 50;
                    return (
                      <button
                        key={d}
                        onClick={() => setDistanceKm(String(d))}
                        className={`block w-full text-left px-3 py-2 font-sarabun transition-colors ${
                          i % 2 ? "bg-navy-800" : "bg-navy-800/60"
                        } ${active ? "!bg-violet-400/15" : "hover:bg-navy-700/70"}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-oxanium text-xs ${active ? "text-violet-300" : "text-slate-300"}`}>
                            {d} กม.
                          </span>
                          <span className="font-sarabun text-[11px] text-slate-500">
                            เหลือ ~{p ? p.arrivalPct.toFixed(0) : "—"}%
                            {p && p.stops.length > 0 && ` · ${p.stops.length} จอด`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-sarabun text-[11px] text-cyan-300">
                            {p ? p.strategy : "—"}
                          </span>
                          <span className="font-oxanium text-[11px] text-slate-400">
                            {p ? formatMinutes(p.totalMin) : "—"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Charging Chart — not relevant on the trip tab */}
        {tab !== "trip" && (
          <div className="bg-navy-800 rounded-3xl p-5 border border-white/5">
            <ChargingChart data={chartData} currentPercent={chartPercent} />
          </div>
        )}

        {/* Footer */}
        <div className="pb-8 text-center space-y-1">
          <p className="font-sarabun text-xs text-slate-600">
            โมเดลจาก telemetry จริง 20 เซสชัน ตู้ ≥120kW · คำนึงถึงอุณหภูมิแบตที่สูงขึ้นระหว่างชาร์จ
          </p>
          <p className="font-sarabun text-[11px] text-slate-700">
            สมมติฐาน: แบตตอนเสียบ ≈ อุณหภูมิภายนอก +3°C · ตู้ 180kW แชร์ 2 คันยังจ่ายเต็ม (รถ cap ~88 kW) · 120kW แชร์เหลือ ~58 kW
          </p>
        </div>
      </div>
    </div>
  );
}

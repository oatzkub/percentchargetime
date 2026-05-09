"use client";

import { useState, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  calcTimeFromPercent,
  calcPercentFromTime,
  formatMinutes,
  chargingSpeed,
} from "@/lib/chargingData";

const ChargingChart = dynamic(() => import("./ChargingChart"), { ssr: false });

type Tab = "percent-to-time" | "time-to-percent";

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
        {/* cap */}
        <rect x={18} y={0} width={24} height={8} rx={4} fill={color} opacity={0.7} />
        {/* body border */}
        <rect x={2} y={8} width={56} height={90} rx={8} fill="none" stroke={color} strokeWidth={2.5} opacity={0.4} />
        {/* fill */}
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
        {/* % label */}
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

function SpeedBadge({ percent }: { percent: number }) {
  const kw = chargingSpeed[Math.floor(percent)] ?? 0;
  return (
    <div className="flex items-center gap-1.5 bg-navy-700/60 border border-cyan-400/20 rounded-full px-3 py-1">
      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
      <span className="font-oxanium text-cyan-300 text-xs font-semibold">
        {kw.toFixed(1)} kW
      </span>
      <span className="font-sarabun text-slate-400 text-xs">ณ ตำแหน่งนี้</span>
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

  const result1 = useCallback(() => {
    const c = Number(currentPct);
    const t = Number(targetPct);
    if (
      currentPct === "" || targetPct === "" ||
      isNaN(c) || isNaN(t) ||
      c < 0 || c > 100 || t < 0 || t > 100 || c >= t
    ) return null;
    const mins = calcTimeFromPercent(c, t);
    return { mins, formatted: formatMinutes(mins) };
  }, [currentPct, targetPct]);

  const result2 = useCallback(() => {
    const s = Number(startPct);
    const h = Number(hours || 0);
    const m = Number(minutes || 0);
    const totalMins = h * 60 + m;
    if (startPct === "" || isNaN(s) || s < 0 || s >= 100 || totalMins <= 0) return null;
    const endPct = calcPercentFromTime(s, totalMins);
    return { endPct, added: endPct - s };
  }, [startPct, hours, minutes]);

  const r1 = result1();
  const r2 = result2();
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
              DC Fast Charging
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
            คำนวณเวลาชาร์จ 60.48 kWh
          </p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="px-4 mb-5">
        <div className="flex bg-navy-700 rounded-2xl p-1 gap-1">
          <button
            onClick={() => setTab("percent-to-time")}
            className={`flex-1 py-2.5 rounded-xl font-sarabun text-sm font-semibold transition-all duration-200 ${
              tab === "percent-to-time"
                ? "bg-cyan-400/20 text-cyan-300 border border-cyan-400/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            % → ⏱ เวลา
          </button>
          <button
            onClick={() => setTab("time-to-percent")}
            className={`flex-1 py-2.5 rounded-xl font-sarabun text-sm font-semibold transition-all duration-200 ${
              tab === "time-to-percent"
                ? "bg-green-400/20 text-green-300 border border-green-400/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            ⏱ เวลา → %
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
                <SpeedBadge percent={Number(currentPct)} />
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
                <p className="font-sarabun text-xs text-slate-500 mt-1">
                  จาก {currentPct}% → {targetPct}%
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
        ) : (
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
                <SpeedBadge percent={Number(startPct)} />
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
                </p>
              </div>
            )}
          </div>
        )}

        {/* Charging Chart */}
        <div className="bg-navy-800 rounded-3xl p-5 border border-white/5">
          <ChargingChart currentPercent={chartPercent} />
        </div>

        {/* Footer */}
        <div className="pb-8 text-center">
          <p className="font-sarabun text-xs text-slate-600">
            ข้อมูลอ้างอิงจากการชาร์จจริง • ความแม่นยำขึ้นอยู่กับสภาพแวดล้อม
          </p>
        </div>
      </div>
    </div>
  );
}

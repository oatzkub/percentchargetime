"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import type { TracePoint } from "@/lib/chargingData";

interface ChargingChartProps {
  data: TracePoint[];
  currentPercent?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-navy-700 border border-cyan-400/30 rounded-xl px-3 py-2 shadow-xl">
        <p className="font-oxanium text-cyan-300 text-sm font-bold">{label}%</p>
        <p className="font-oxanium text-white text-base">
          {payload[0].value.toFixed(1)}{" "}
          <span className="text-cyan-400 text-xs">kW</span>
        </p>
      </div>
    );
  }
  return null;
};

export default function ChargingChart({ data, currentPercent }: ChargingChartProps) {
  return (
    <div className="w-full">
      <p className="font-sarabun text-xs text-slate-400 mb-3 text-center">
        เส้นพลังงานตามเงื่อนไขที่เลือก (แบตร้อนขึ้นระหว่างชาร์จ → กำลังลดลงเป็นขั้น)
      </p>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart
          data={data}
          margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="speedGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#00d4ff" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#00d4ff" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#1c2745"
            vertical={false}
          />
          <XAxis
            dataKey="percent"
            tick={{ fill: "#64748b", fontSize: 10, fontFamily: "Oxanium" }}
            tickLine={false}
            axisLine={{ stroke: "#1c2745" }}
            ticks={[0, 20, 40, 60, 80, 100]}
            tickFormatter={(v) => `${v}%`}
          />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 10, fontFamily: "Oxanium" }}
            tickLine={false}
            axisLine={false}
            domain={[0, 95]}
            ticks={[0, 30, 50, 70, 90]}
            tickFormatter={(v) => `${v}`}
          />
          <Tooltip content={<CustomTooltip />} />
          {currentPercent !== undefined && (
            <ReferenceLine
              x={currentPercent}
              stroke="#00ff9d"
              strokeWidth={2}
              strokeDasharray="4 3"
              label={{
                value: `${currentPercent}%`,
                fill: "#00ff9d",
                fontSize: 10,
                fontFamily: "Oxanium",
                position: "top",
              }}
            />
          )}
          <Area
            type="stepAfter"
            dataKey="kw"
            stroke="#00d4ff"
            strokeWidth={2}
            fill="url(#speedGrad)"
            dot={false}
            activeDot={{
              r: 5,
              fill: "#00d4ff",
              stroke: "#060912",
              strokeWidth: 2,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

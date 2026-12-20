// Charts for the coach analytics page (Recharts).
// Style rules: one series colour (validated teal), thin bars with rounded ends,
// light hairline grid, a tooltip on hover, and a "Show table" view for every chart.
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const SERIES = "#0d9488";       // teal-600: passes the palette validator on white
const GRID = "#e2e8f0";         // slate-200
const TEXT = "#334155";         // slate-700
const TEXT_SECONDARY = "#64748b"; // slate-500
const AXIS_TICK = { fill: TEXT_SECONDARY, fontSize: 12 };

// Card with a title, the chart, and a button that swaps the chart for a table.
export function ChartCard({ title, subtitle, table, children }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <div className="card">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">{title}</h2>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
        <button type="button" onClick={() => setShowTable(!showTable)} className="shrink-0 text-sm font-semibold text-teal-700 hover:underline">
          {showTable ? "Show chart" : "Show table"}
        </button>
      </div>
      {showTable ? <div className="overflow-x-auto">{table}</div> : children}
    </div>
  );
}

// Value label at the end of a bar, on a small white box so a reference line behind it can't cross the number.
function BarEndLabel({ x, y, width, height, value }) {
  const text = String(value);
  const boxWidth = text.length * 7 + 8;
  const left = x + width + 4;
  const middle = y + height / 2;
  return (
    <g>
      <rect x={left} y={middle - 9} width={boxWidth} height={18} rx={3} fill="#ffffff" />
      <text x={left + 4} y={middle} dominantBaseline="central" fill={TEXT} fontSize={12}>
        {text}
      </text>
    </g>
  );
}

function TooltipBox({ children }) {
  return <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md">{children}</div>;
}

// --- Average percentile by region (horizontal bars) ---------------------------
export function RegionChart({ data }) {
  const height = Math.max(160, data.length * 36 + 40);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 18, right: 40, bottom: 0, left: 0 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={AXIS_TICK} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="region" width={110} tick={{ ...AXIS_TICK, fill: TEXT }} axisLine={false} tickLine={false} />
        <ReferenceLine
          x={50}
          stroke={TEXT_SECONDARY}
          strokeWidth={1.5}
          strokeDasharray="6 4"
          label={{ value: "Median 50", position: "top", fill: TEXT_SECONDARY, fontSize: 11 }}
        />
        <Tooltip
          cursor={{ fill: "#f1f5f9" }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox>
                <p className="font-semibold text-slate-800">{payload[0].payload.region}</p>
                <p className="text-slate-600">Average percentile: {payload[0].payload.averagePercentile}</p>
                <p className="text-slate-600">Athletes: {payload[0].payload.athletes}</p>
                <p className="text-slate-600">
                  Top: {payload[0].payload.topAthlete.name} ({payload[0].payload.topAthlete.percentile})
                </p>
              </TooltipBox>
            ) : null
          }
        />
        <Bar dataKey="averagePercentile" fill={SERIES} barSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}>
          <LabelList dataKey="averagePercentile" content={BarEndLabel} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RegionTable({ data }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-slate-500">
        <tr>
          <th className="py-2 pr-3">Region</th>
          <th className="py-2 pr-3">Athletes</th>
          <th className="py-2 pr-3">Avg percentile</th>
          <th className="py-2">Top athlete</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {data.map((r) => (
          <tr key={r.region}>
            <td className="py-2 pr-3 font-medium">{r.region}</td>
            <td className="py-2 pr-3">{r.athletes}</td>
            <td className="py-2 pr-3">{r.averagePercentile}</td>
            <td className="py-2">
              {r.topAthlete.name} ({r.topAthlete.percentile})
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// --- Score distribution (columns) ----------------------------------------------
// unit: what the score counts, e.g. "good-form reps" or "cm"
export function DistributionChart({ data, unit = "good-form reps" }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 20, right: 8, bottom: 8, left: -16 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="range"
          interval={0}
          tick={{ ...AXIS_TICK, fontSize: 11 }}
          axisLine={{ stroke: GRID }}
          tickLine={false}
          label={{ value: `Score (${unit})`, position: "insideBottom", offset: -4, fill: TEXT_SECONDARY, fontSize: 12 }}
          height={40}
        />
        <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: "#f1f5f9" }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox>
                <p className="font-semibold text-slate-800">
                  {payload[0].payload.range} {unit === "cm" ? "cm" : "reps"}
                </p>
                <p className="text-slate-600">
                  {payload[0].payload.athletes} athlete{payload[0].payload.athletes === 1 ? "" : "s"}
                </p>
              </TooltipBox>
            ) : null
          }
        />
        <Bar dataKey="athletes" fill={SERIES} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          <LabelList dataKey="athletes" position="top" fill={TEXT} fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DistributionTable({ data, unit = "good-form reps" }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-slate-500">
        <tr>
          <th className="py-2 pr-3">Score ({unit === "cm" ? "cm" : "reps"})</th>
          <th className="py-2">Athletes</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {data.map((d) => (
          <tr key={d.range}>
            <td className="py-2 pr-3">{d.range}</td>
            <td className="py-2">{d.athletes}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

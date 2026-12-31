"use client";

import { CartesianGrid, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLOURS = ["var(--color-series-1)", "var(--color-series-2)", "var(--color-series-3)", "var(--color-series-4)"];
const DASHES = [undefined, "6 4", "2 3", "9 3 2 3"];
const BOX = { background: "var(--color-raised)", border: "1px solid var(--color-line-strong)", borderRadius: 6 };
const legend = (v: string) => <span style={{ color: "var(--color-soft)" }}>{v}</span>;

export function PercentileRadar({ data, names }: { data: Record<string, string | number | null>[]; names: string[] }) {
  return (
    <div role="img" aria-label={`Percentile radar for ${names.join(" and ")}`}>
      <ResponsiveContainer width="100%" height={380}>
        <RadarChart data={data} outerRadius="68%">
          <PolarGrid stroke="var(--color-line-strong)" />
          <PolarAngleAxis dataKey="metric" tick={{ fill: "var(--color-soft)", fontSize: 12 }} />
          <PolarRadiusAxis domain={[0, 100]} tickCount={5} tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} angle={90} />
          {names.map((n, i) => (
            <Radar key={n} name={n} dataKey={`p${i}`} stroke={COLOURS[i]} strokeWidth={2} strokeDasharray={DASHES[i]} fill={COLOURS[i]} fillOpacity={0.12} isAnimationActive={false} />
          ))}
          <Tooltip contentStyle={BOX} labelStyle={{ color: "var(--color-text)" }} itemStyle={{ color: "var(--color-soft)" }} />
          <Legend itemSorter={null} iconSize={10} formatter={legend} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SeasonLines({ data, names, label }: { data: Record<string, string | number | null>[]; names: string[]; label: string }) {
  return (
    <div role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="name" tick={{ fill: "var(--color-muted)", fontSize: 13 }} tickLine={false} axisLine={{ stroke: "var(--color-line-strong)" }} minTickGap={14} />
          <YAxis tick={{ fill: "var(--color-muted)", fontSize: 13 }} tickLine={false} axisLine={false} allowDecimals={false} width={52} />
          <Tooltip contentStyle={BOX} labelStyle={{ color: "var(--color-text)" }} itemStyle={{ color: "var(--color-soft)" }} />
          <Legend itemSorter={null} iconSize={10} formatter={legend} />
          {names.map((n, i) => (
            <Line key={n} name={n} dataKey={`p${i}`} stroke={COLOURS[i]} strokeWidth={2} strokeDasharray={DASHES[i]} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

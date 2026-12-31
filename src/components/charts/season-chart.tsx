"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface SeriesDef {
  key: string;
  label: string;
}
const COLOURS = ["var(--color-series-1)", "var(--color-series-2)", "var(--color-series-3)", "var(--color-series-4)"];
const TICK = { fill: "var(--color-muted)", fontSize: 13 };

/** Grouped bars on one shared axis. `highlight` dims the seasons outside the current selection. */
export function SeasonBars({ data, series, label, height = 260 }: { data: Record<string, string | number | null>[]; series: SeriesDef[]; label: string; height?: number }) {
  return (
    <div role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 0, left: -18, bottom: 0 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="name" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--color-line-strong)" }} interval="preserveStartEnd" minTickGap={12} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} width={52} />
          <Tooltip cursor={{ fill: "rgb(255 255 255 / .05)" }} contentStyle={{ background: "var(--color-raised)", border: "1px solid var(--color-line-strong)", borderRadius: 6 }} labelStyle={{ color: "var(--color-text)", fontWeight: 600 }} itemStyle={{ color: "var(--color-soft)" }} formatter={(v) => (typeof v === "number" ? Number(v.toFixed(2)) : v)} />
          {series.length > 1 ? <Legend itemSorter={null} iconType="square" iconSize={10} formatter={(v: string) => <span style={{ color: "var(--color-soft)" }}>{v}</span>} /> : null}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLOURS[i]} radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface Point {
  slug: string;
  name: string;
  team: string;
  x: number;
  y: number;
}

const W = 1000;
const H = 560;
const PAD = { left: 62, right: 24, top: 18, bottom: 56 };

function ticks(max: number): number[] {
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50].find((s) => max / s <= 6) ?? 100;
  return Array.from({ length: Math.floor(max / step + 1e-9) + 1 }, (_, i) => Number((i * step).toFixed(2)));
}

/** One dot per player. The furthest from the pack are named; every other name shows on focus, tap or hover. */
export function ScatterPlot({ points, xLabel, yLabel, diagonal }: { points: Point[]; xLabel: string; yLabel: string; diagonal?: boolean }) {
  const router = useRouter();
  const [active, setActive] = useState<string | null>(null);
  const maxX = Math.max(...points.map((p) => p.x)) * 1.06 || 1;
  const maxY = Math.max(...points.map((p) => p.y)) * 1.08 || 1;
  const sx = (v: number) => PAD.left + (v / maxX) * (W - PAD.left - PAD.right);
  const sy = (v: number) => H - PAD.bottom - (v / maxY) * (H - PAD.top - PAD.bottom);
  const named: Point[] = [];
  for (const p of [...points].sort((a, b) => b.x / maxX + b.y / maxY - (a.x / maxX + a.y / maxY))) {
    if (named.length >= 9) break;
    if (named.every((n) => Math.abs(sx(n.x) - sx(p.x)) > 120 || Math.abs(sy(n.y) - sy(p.y)) > 26)) named.push(p);
  }
  const current = points.find((p) => p.slug === active);
  const end = Math.min(maxX, maxY);
  return (
    <div>
      <div className="scroll-x" tabIndex={-1}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[40rem]" role="group" aria-label={`Scatter plot of ${yLabel} against ${xLabel} for ${points.length} players`}>
          <g fontSize="15" fill="var(--color-muted)">
            {ticks(maxY).map((t) => <g key={t}><path d={`M${PAD.left} ${sy(t)}H${W - PAD.right}`} stroke="var(--color-line)" /><text x={PAD.left - 10} y={sy(t) + 5} textAnchor="end">{t}</text></g>)}
            {ticks(maxX).map((t) => <text key={t} x={sx(t)} y={H - PAD.bottom + 24} textAnchor="middle">{t}</text>)}
            <text x={(W + PAD.left) / 2} y={H - 8} textAnchor="middle" fill="var(--color-soft)">{xLabel}</text>
            <text transform={`translate(16 ${(H - PAD.bottom) / 2}) rotate(-90)`} textAnchor="middle" fill="var(--color-soft)">{yLabel}</text>
          </g>
          {diagonal ? <g><path d={`M${sx(0)} ${sy(0)}L${sx(end)} ${sy(end)}`} stroke="var(--color-line-strong)" strokeDasharray="6 5" /><text x={sx(end * 0.96)} y={sy(end * 0.96) + 26} textAnchor="end" fontSize="14" fill="var(--color-muted)">Scored exactly as expected</text></g> : null}
          {points.map((p) => (
            <a
              key={p.slug}
              href={`/players/${p.slug}`}
              aria-label={`${p.name}, ${p.team}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`}
              onClick={(e) => {
                e.preventDefault();
                // The first tap on a touch screen names the player, the second opens the profile.
                if (active === p.slug || matchMedia("(hover: hover)").matches) router.push(`/players/${p.slug}`);
                else setActive(p.slug);
              }}
              onPointerEnter={() => setActive(p.slug)}
              onFocus={() => setActive(p.slug)}
            >
              <circle cx={sx(p.x)} cy={sy(p.y)} r={16} fill="transparent" />
              <circle cx={sx(p.x)} cy={sy(p.y)} r={active === p.slug ? 8 : 5.5} fill={active === p.slug ? "var(--color-lime)" : "var(--color-series-1)"} stroke="var(--color-canvas)" strokeWidth={2} />
            </a>
          ))}
          <g fontSize="15" fontWeight="500" fill="var(--color-text)" pointerEvents="none" stroke="var(--color-canvas)" strokeWidth="4" paintOrder="stroke">
            {named.map((p) => <text key={p.slug} x={sx(p.x) + (sx(p.x) > W - 170 ? -11 : 11)} y={sy(p.y) + 5} textAnchor={sx(p.x) > W - 170 ? "end" : "start"}>{p.name}</text>)}
          </g>
        </svg>
      </div>
      <p className="mt-2 min-h-6 text-soft" aria-live="polite">{current ? <><strong className="text-text">{current.name}</strong>, {current.team}: {current.y.toFixed(2)} and {current.x.toFixed(2)}</> : "Point at or tap a dot to see who it is."}</p>
    </div>
  );
}

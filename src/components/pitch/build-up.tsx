import type { BuildUpStep } from "@/server/queries/goals";
import { cn } from "@/lib/utils";
import { Pitch } from "./pitch";

/** Draws a goal pass by pass from recorded coordinates. Animates once, or not at all if motion is reduced. */
export function BuildUp({ steps, className }: { steps: BuildUpStep[]; className?: string }) {
  const shot = steps.at(-1);
  if (!shot) return null;
  const passes = steps.filter((s) => s.type === "PASS").length;
  const step = Math.min(0.32, 5 / steps.length);
  const labelled = new Set<string>();
  const placed: { x: number; y: number }[] = [];
  // Names are drawn once each and skipped where they would sit on top of another.
  const room = (x: number, y: number) => placed.every((p) => Math.abs(p.x - x) > 13 || Math.abs(p.y - y) > 3.2);
  return (
    <Pitch className={cn(className)} label={`${passes} passes before ${shot.player ?? "the"} goal, drawn on a pitch`}>
      {steps.map((s, i) => {
        const isShot = s.type === "SHOT";
        const carry = s.type === "CARRY";
        const showName = s.player && !carry && (isShot || (!labelled.has(s.player) && s.player !== shot.player && room(s.x, s.y)));
        if (s.player && showName) {
          labelled.add(s.player);
          placed.push({ x: s.x, y: s.y });
        }
        const before = steps[i - 1];
        const gap = before && Math.hypot((before.endX ?? s.x) - s.x, (before.endY ?? s.y) - s.y) > 1.2;
        return (
          <g key={s.sequence}>
            {/* The clip path draws the line; pathLength=1 makes one dash cover it whatever its length. */}
            <path d={`M${s.x} ${s.y}L${s.endX} ${s.endY}`} pathLength={1} strokeDasharray={carry ? undefined : "1"} className={carry ? undefined : "animate-draw"} style={carry ? { strokeDasharray: "0.045 0.035" } : { animationDelay: `${i * step}s`, animationDuration: `${step * 1.6}s` }} stroke={isShot ? "var(--color-lime)" : carry ? "rgb(195 204 198 / .55)" : "var(--color-series-1)"} strokeWidth={isShot ? 0.75 : carry ? 0.22 : 0.42} fill="none" />
            {gap ? <path d={`M${before.endX} ${before.endY}L${s.x} ${s.y}`} stroke="rgb(195 204 198 / .45)" strokeWidth={0.2} strokeDasharray=".6 .7" /> : null}
            {carry ? null : <circle cx={s.x} cy={s.y} r={isShot ? 1.1 : 0.65} fill={isShot ? "var(--color-lime)" : "var(--color-text)"} />}
            {showName ? (
              <text x={s.x} y={s.y - 1.7} textAnchor={s.x > 92 ? "end" : s.x < 12 ? "start" : "middle"} fontSize={isShot ? 2.8 : 2.1} fontWeight={isShot ? 700 : 500} fill={isShot ? "var(--color-lime)" : "var(--color-soft)"} stroke="var(--color-pitch-ink)" strokeWidth={0.6} paintOrder="stroke">
                {s.player}
              </text>
            ) : null}
          </g>
        );
      })}
    </Pitch>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A pitch in metres (105 × 68). Children draw in the same units. `half` shows the final 48 m
 * turned upright, goal at the top, which fits a shot map far better than half a landscape pitch.
 */
export function Pitch({ children, half, label, className }: { children?: ReactNode; half?: boolean; label: string; className?: string }) {
  const line = { fill: "none", stroke: "rgb(241 244 239 / .32)", strokeWidth: 0.25 };
  return (
    <svg viewBox={half ? "-1.5 -2 71 50" : "-1.5 -1.5 108 71"} role="img" aria-label={label} className={cn("block w-full rounded-panel bg-pitch-ink", className)}>
      <g transform={half ? "matrix(0 -1 1 0 0 105)" : undefined}>
      <g {...line}>
        <rect width="105" height="68" />
        <path d="M52.5 0v68" />
        <circle cx="52.5" cy="34" r="9.150" />
        {[0, 1].map((side) => (
          <g key={side} transform={side ? "translate(105 68) rotate(180)" : undefined}>
            <path d="M0 13.850h16.500v40.300H0M0 24.850h5.500v18.300H0M16.500 26.700a9.150 9.150 0 0 1 0 14.600M0 1a1 1 0 0 0 1-1M0 67a1 1 0 0 1 1 1" />
            <path d="M0 30.340h-1.200v7.320H0" />
          </g>
        ))}
      </g>
      <g fill="rgb(241 244 239 / .4)">
        <circle cx="52.5" cy="34" r=".4" />
        <circle cx="11" cy="34" r=".35" />
        <circle cx="94" cy="34" r=".35" />
      </g>
      {children}
      </g>
    </svg>
  );
}

export function AttackArrow({ up }: { up?: boolean }) {
  if (up) return <p className="mt-2 text-sm text-muted">Attacking towards the top</p>;
  return (
    <p className="mt-2 flex items-center gap-2 text-sm text-muted">
      Attacking
      <svg viewBox="0 0 48 8" className="w-12" aria-hidden>
        <path d="M0 4h45M41 .8 45.500 4 41 7.200" fill="none" stroke="currentColor" />
      </svg>
    </p>
  );
}

"use client";

import type { PointerEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

const MAX = 9;

/** Pointer tilt through CSS variables: no React render, no animation loop, no WebGL per card. */
export function Tilt({ children, className }: { children: ReactNode; className?: string }) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const box = el.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    el.dataset.active = "";
    el.style.setProperty("--ry", `${(x - 0.5) * 2 * MAX}deg`);
    el.style.setProperty("--rx", `${(0.5 - y) * 2 * MAX}deg`);
    el.style.setProperty("--lx", `${x * 100}%`);
    el.style.setProperty("--ly", `${y * 100}%`);
  };
  const rest = (e: PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    delete el.dataset.active;
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
  };
  return (
    <div className={cn("tilt", className)} onPointerMove={move} onPointerDown={move} onPointerLeave={rest} onPointerUp={(e) => e.pointerType !== "mouse" && rest(e)} onPointerCancel={rest}>
      {children}
    </div>
  );
}

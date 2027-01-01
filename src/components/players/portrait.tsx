"use client";
/* eslint-disable @next/next/no-img-element -- licensed portraits are linked from Wikimedia, which already serves them resized */

import { useState, type CSSProperties, type ReactNode } from "react";

/** A remote picture, such as a player's photo. If there is none, or it does not load, `children` shows instead. */
export function Portrait({ src, name, className, style, children }: { src: string | null | undefined; name: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return children;
  return (
    <img
      src={src} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} className={className} style={style}
      // An image that failed before React attached its listeners is caught here.
      ref={(el) => { if (el?.complete && el.naturalWidth === 0 && el.currentSrc) setFailed(src); }}
      onError={() => setFailed(src)}
    />
  );
}

/** Photo first, with the 3D card one tap away. */
export function PortraitStage({ photo, name, credit, card }: { photo: string; name: string; credit: ReactNode; card: ReactNode }) {
  const [view, setView] = useState<"photo" | "card">("photo");
  return (
    <div className="mx-auto w-full max-w-72 sm:max-w-80">
      {view === "photo" ? (
        <Portrait src={photo} name={name} className="h-[21rem] w-full rounded-panel border border-line bg-surface object-cover object-[50%_18%] sm:h-[25rem]">{card}</Portrait>
      ) : card}
      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="min-w-0 text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">{credit}</p>
        <button type="button" onClick={() => setView(view === "photo" ? "card" : "photo")} className="link min-h-11 shrink-0 text-sm font-semibold">{view === "photo" ? "Show 3D card" : "Show photo"}</button>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import type { Connection } from "@/hooks/use-live";
import { cn } from "@/lib/utils";

const STALE_AFTER = 150;

/** Says when the data last changed hands, and says so plainly when it is late. */
export function Freshness({ at, connection, playing }: { at: string; connection: Connection; playing: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 5_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  const time = now === null ? null : new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(at));
  const age = now === null ? 0 : (now - Date.parse(at)) / 1000;
  const late = playing && age > STALE_AFTER;
  const text = !playing ? (time ? `Last updated ${new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(at))}` : "") : late ? `Updates are late. Last one at ${time}` : connection === "reconnecting" ? `Reconnecting. Last update ${time}` : time ? `Updated ${time}` : "Connecting";
  return (
    <p className={cn("flex items-center justify-center gap-2 text-sm", late || connection === "reconnecting" ? "text-amber" : "text-muted")} role="status">
      {playing ? <span aria-hidden className={cn("size-2 rounded-full", late || connection === "reconnecting" ? "bg-amber" : "animate-live bg-lime")} /> : null}
      <span suppressHydrationWarning>{text}</span>
    </p>
  );
}

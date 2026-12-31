"use client";

import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/** Server and first paint use UTC, then the reader's own zone takes over. */
export function LocalTime({ iso, exact = true, mode = "both" }: { iso: string; exact?: boolean; mode?: "time" | "date" | "both" }) {
  const zone = useSyncExternalStore(never, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "UTC");
  const date = new Date(iso);
  // A date without a known kick-off time must not shift to the day before.
  const timeZone = exact ? zone : "UTC";
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(date.getUTCFullYear() === new Date().getUTCFullYear() ? {} : { year: "numeric" }), timeZone }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  const text = mode === "date" || !exact ? (mode === "time" ? "Time TBC" : day) : mode === "time" ? time : `${day}, ${time}`;
  return (
    <time dateTime={iso} title={exact ? `${date.toUTCString()}` : undefined}>
      {text}
    </time>
  );
}

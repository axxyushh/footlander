"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "../ui/button";

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);

/** Days run from midnight to midnight where the reader is, so the offset travels in the URL. */
export function DayNav({ day, offset, explicit }: { day: string; offset: number; explicit: boolean }) {
  const router = useRouter();
  const go = (d: string) => router.push(`/live?date=${d}&tz=${-new Date(`${d}T12:00:00`).getTimezoneOffset()}`, { scroll: false });
  useEffect(() => {
    const local = -new Date().getTimezoneOffset();
    if (!explicit && local !== offset) {
      const today = new Date(Date.now() + local * 60_000).toISOString().slice(0, 10);
      router.replace(`/live?date=${today}&tz=${local}`, { scroll: false });
    }
  }, [explicit, offset, router]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="icon" aria-label="Previous day" onClick={() => go(shift(day, -1))}><ChevronLeft aria-hidden /></Button>
      <input type="date" aria-label="Date" value={day} onChange={(e) => e.target.value && go(e.target.value)} className="min-h-11 rounded-control border border-line-strong bg-surface px-3 text-base" />
      <Button variant="secondary" size="icon" aria-label="Next day" onClick={() => go(shift(day, 1))}><ChevronRight aria-hidden /></Button>
    </div>
  );
}

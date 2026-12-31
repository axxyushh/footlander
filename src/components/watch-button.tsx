"use client";

import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { useToast } from "./ui/toast";

interface Props {
  entityType: "PLAYER" | "TEAM" | "COMPETITION" | "FIXTURE";
  entityId: number;
  name: string;
  initial: boolean;
  signedIn: boolean;
  compact?: boolean;
}

export function WatchButton({ entityType, entityId, name, initial, signedIn, compact }: Props) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const toggle = () => {
    if (!signedIn) return router.push(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`);
    const next = !on;
    setOn(next);
    start(async () => {
      try {
        await api("/api/v1/watchlists/items", { method: next ? "POST" : "DELETE", body: { entityType, entityId } });
        toast(next ? `${name} added to your watchlist.` : `${name} removed from your watchlist.`);
      } catch (err) {
        setOn(!next);
        toast(errorText(err), "bad");
      }
    });
  };
  const Icon = on ? EyeOff : Eye;
  if (compact) {
    return (
      <button type="button" onClick={toggle} disabled={pending} aria-pressed={on} aria-label={`${on ? "Stop watching" : "Watch"} ${name}`} className={cn("flex min-h-11 flex-1 items-center justify-center gap-2 text-sm font-medium hover:bg-raised hover:text-text", on ? "text-lime" : "text-muted")}>
        <Icon className="size-4" aria-hidden /> {on ? "Watching" : "Watch"}
      </button>
    );
  }
  return (
    <Button variant={on ? "secondary" : "primary"} onClick={toggle} disabled={pending} aria-pressed={on}>
      <Icon aria-hidden /> {on ? "Watching" : "Watch"}
    </Button>
  );
}

"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

/** One favourite club per person. Choosing another replaces it. */
export function FavouriteButton({ clubId, name, initial, compact }: { clubId: number; name: string; initial: boolean; compact?: boolean }) {
  const [on, setOn] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  // The list around this button may have changed the favourite.
  if (seen !== initial) {
    setSeen(initial);
    setOn(initial);
  }
  return (
    <Button
      variant="ghost" size={compact ? "icon" : "default"} disabled={pending} aria-pressed={on} aria-label={compact ? `${name} is my favourite club` : undefined}
      onClick={() => {
        const next = !on;
        setOn(next);
        start(async () => {
          try {
            await api("/api/v1/me/favourite-club", { method: "PUT", body: { clubId: next ? clubId : null } });
            toast(next ? `${name} is now your favourite club.` : `${name} is no longer your favourite club.`);
            router.refresh();
          } catch (err) {
            setOn(!next);
            toast(errorText(err), "bad");
          }
        });
      }}
    >
      <Star className={cn(on && "fill-lime text-lime")} aria-hidden />{compact ? null : on ? "Favourite club" : "Make favourite"}
    </Button>
  );
}

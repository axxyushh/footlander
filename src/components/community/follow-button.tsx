"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

export function FollowButton({ targetType, targetId, name, initial, signedIn }: { targetType: "USER" | "TEAM" | "PLAYER"; targetId: string; name: string; initial: boolean; signedIn: boolean }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      aria-pressed={on}
      onClick={() => {
        if (!signedIn) return router.push(`/sign-in?next=${encodeURIComponent(location.pathname)}`);
        const next = !on;
        setOn(next);
        start(async () => {
          try {
            await api("/api/v1/follows", { method: "PUT", body: { targetType, targetId, following: next } });
            toast(next ? `Posts about ${name} now appear under Following.` : `You no longer follow ${name}.`);
          } catch (err) {
            setOn(!next);
            toast(errorText(err), "bad");
          }
        });
      }}
    >
      {on ? "Following" : "Follow"}
    </Button>
  );
}

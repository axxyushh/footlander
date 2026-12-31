"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

export function BlockButton({ userId, name, blocked }: { userId: string; name: string; blocked: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="small" disabled={pending} onClick={() => start(async () => {
      try {
        await api("/api/v1/blocks", { method: "PUT", body: { userId, blocked: !blocked } });
        toast(blocked ? `${name} is unblocked.` : `${name} is blocked. You no longer see each other's posts.`);
        router.refresh();
      } catch (err) {
        toast(errorText(err), "bad");
      }
    })}>{blocked ? "Unblock" : "Block"}</Button>
  );
}

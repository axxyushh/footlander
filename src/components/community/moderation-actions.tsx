"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

export function ModerationActions({ reportId, hidden }: { reportId: string; hidden: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const act = (action: string, done: string) => start(async () => {
    try {
      await api(`/api/v1/admin/reports/${reportId}`, { body: { action } });
      toast(done);
      router.refresh();
    } catch (err) {
      toast(errorText(err), "bad");
    }
  });
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="small" disabled={pending} onClick={() => act("hide", "Hidden from everyone.")}>{hidden ? "Keep hidden" : "Hide"}</Button>
      <Button size="small" variant="secondary" disabled={pending} onClick={() => act(hidden ? "restore" : "dismiss", hidden ? "Visible again." : "Report dismissed.")}>{hidden ? "Restore" : "Dismiss"}</Button>
      <Button size="small" variant="danger" disabled={pending} onClick={() => act("suspend", "Hidden, and the author can't post for 7 days.")}>Hide and suspend 7 days</Button>
    </div>
  );
}

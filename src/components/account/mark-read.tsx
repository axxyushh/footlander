"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { api } from "@/lib/api-client";
import { Button } from "../ui/button";

export function MarkAllRead() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button variant="secondary" disabled={pending} onClick={() => start(async () => { await api("/api/v1/notifications", { method: "PATCH", body: {} }); router.refresh(); })}>Mark all as read</Button>;
}

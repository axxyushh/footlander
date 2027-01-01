"use client";

import { useState } from "react";
import { Button } from "../ui/button";

export function UnsubscribeButton({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done" | "failed">("ask");
  if (state === "done") return <p role="status" className="max-w-prose text-lg">Done. You will get no more match emails. Your watchlist has not changed.</p>;
  return (
    <div className="max-w-prose">
      <p className="text-soft">You will stop getting emails about every match, club and competition you watch. Notifications inside Footlander stay on.</p>
      <Button className="mt-5" disabled={state === "busy"} onClick={async () => {
        setState("busy");
        const ok = await fetch(`/api/v1/unsubscribe?token=${encodeURIComponent(token)}`, { method: "POST" }).then((r) => r.ok, () => false);
        setState(ok ? "done" : "failed");
      }}>{state === "busy" ? "Stopping…" : "Stop match emails"}</Button>
      {state === "failed" ? <p role="alert" className="mt-3 text-red">That did not work. Try again.</p> : null}
    </div>
  );
}

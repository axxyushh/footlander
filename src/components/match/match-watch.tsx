"use client";

import { Eye, EyeOff, Mail, MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { Dialog, DialogContent } from "../ui/dialog";
import { useToast } from "../ui/toast";

/** Watching a match, and asking first whether to email about it. */
export function MatchWatch({ fixtureId, name, watching, emails, over, signedIn, mailReady }: { fixtureId: number; name: string; watching: boolean; emails: boolean; over: boolean; signedIn: boolean; mailReady: boolean }) {
  const [on, setOn] = useState(watching);
  const [mail, setMail] = useState(emails);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const item = { entityType: "FIXTURE", entityId: fixtureId };
  const run = (work: () => Promise<void>) => start(async () => {
    try {
      await work();
    } catch (err) {
      toast(errorText(err), "bad");
    }
  });
  const toggle = () => {
    if (!signedIn) return router.push(`/sign-in?next=${encodeURIComponent(location.pathname)}`);
    run(async () => {
      await api("/api/v1/watchlists/items", { method: on ? "DELETE" : "POST", body: item });
      if (on) setMail(false);
      else if (!over) setAsking(true);
      toast(on ? `${name} removed from your watchlist.` : `${name} added to your watchlist.`);
      setOn(!on);
    });
  };
  const email = (next: boolean) => run(async () => {
    await api("/api/v1/watchlists/items", { method: "PATCH", body: { ...item, emailUpdates: next, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
    setMail(next);
    setAsking(false);
    toast(!next ? "No emails for this match." : mailReady ? "We'll email you at kick-off and full time." : "Saved. Emails start once this site has a mail server.");
  });
  return (
    <>
      <Button variant={on ? "secondary" : "primary"} onClick={toggle} disabled={pending} aria-pressed={on}>{on ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {on ? "Watching" : "Watch"}</Button>
      {on && !over ? <Button variant="secondary" onClick={() => email(!mail)} disabled={pending} aria-pressed={mail}>{mail ? <MailCheck aria-hidden className="text-lime" /> : <Mail aria-hidden />} {mail ? "Emails on" : "Email me"}</Button> : null}
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent title="Email you about this match?" description={`You are watching ${name}. We can send one email when it kicks off and one with the final score.`}>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => email(true)} disabled={pending}><Mail aria-hidden /> Yes, email me</Button>
            <Button variant="secondary" onClick={() => setAsking(false)}>No thanks</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogTrigger } from "../ui/dialog";
import { Field, Input, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";

export function ProfileForm({ initial }: { initial: { displayName: string; handle: string; bio: string } }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <form className="grid max-w-lg gap-4" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        setError(null);
        try {
          await api("/api/v1/me", { method: "PATCH", body: form });
          toast("Profile saved.");
          router.refresh();
        } catch (err) {
          setError(errorText(err));
        }
      });
    }}>
      <Field label="Display name"><Input required maxLength={40} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
      <Field label="Handle" hint="3 to 20 letters, numbers or underscores."><Input required autoCapitalize="none" value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} /></Field>
      <Field label="About you"><Textarea maxLength={200} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></Field>
      {error ? <p role="alert" className="text-red">{error}</p> : null}
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}

interface NotificationRow { type: string; label: string; help: string; inApp: boolean; /** Null when this type is never emailed. */ email: boolean | null }
const SWITCH = "h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-line-strong transition-colors before:block before:size-5 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-text before:transition-transform checked:bg-pitch checked:before:translate-x-[1.375rem]";

export function NotificationSettings({ rows }: { rows: NotificationRow[] }) {
  const [state, setState] = useState(rows);
  const toast = useToast();
  const set = async (type: string, change: { inApp?: boolean; email?: boolean }) => {
    const before = state.find((r) => r.type === type)!;
    setState((s) => s.map((r) => (r.type === type ? { ...r, ...change } : r)));
    try {
      await api("/api/v1/notifications/preferences", { method: "PUT", body: { type, ...change } });
    } catch (err) {
      setState((s) => s.map((r) => (r.type === type ? before : r)));
      toast(errorText(err), "bad");
    }
  };
  return (
    <ul className="max-w-xl border-t border-line">
      {state.map((r) => (
        <li key={r.type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 border-b border-line py-2.5">
          <span><span className="font-medium">{r.label}</span><span className="block text-sm text-muted">{r.help}</span></span>
          <span className="grid gap-1">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-soft">In app<input type="checkbox" role="switch" aria-label={`${r.label} in the app`} checked={r.inApp} onChange={(e) => void set(r.type, { inApp: e.target.checked })} className={SWITCH} /></label>
            {r.email !== null ? <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-soft">Email<input type="checkbox" role="switch" aria-label={`${r.label} by email`} checked={r.email} onChange={(e) => void set(r.type, { email: e.target.checked })} className={SWITCH} /></label> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SignOutDev() {
  const router = useRouter();
  return <Button variant="secondary" onClick={async () => { await api("/api/v1/dev-session", { method: "DELETE" }); router.push("/"); router.refresh(); }}>Sign out</Button>;
}

export function DeleteAccount() {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="danger">Delete account</Button></DialogTrigger>
      <DialogContent title="Delete your account?" description="Your posts, replies, watchlist, notifications and fantasy teams are deleted straight away. This cannot be undone.">
        <Field label="Type DELETE to confirm"><Input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></Field>
        <Button variant="danger" className="mt-4 w-full" disabled={text !== "DELETE" || pending} onClick={() => start(async () => {
          try {
            await api("/api/v1/me", { method: "DELETE", body: { confirm: "DELETE" } });
            await fetch("/api/v1/dev-session", { method: "DELETE" });
            // A full load, so nothing of the deleted account stays in memory.
            location.replace(new URL("/", location.origin));
          } catch (err) {
            toast(errorText(err), "bad");
          }
        })}>Delete account</Button>
      </DialogContent>
    </Dialog>
  );
}

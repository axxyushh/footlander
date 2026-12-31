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

export function NotificationSettings({ rows }: { rows: { type: string; label: string; help: string; inApp: boolean }[] }) {
  const [state, setState] = useState(rows);
  const toast = useToast();
  const toggle = async (type: string, inApp: boolean) => {
    setState((s) => s.map((r) => (r.type === type ? { ...r, inApp } : r)));
    try {
      await api("/api/v1/notifications/preferences", { method: "PUT", body: { type, inApp } });
    } catch (err) {
      setState((s) => s.map((r) => (r.type === type ? { ...r, inApp: !inApp } : r)));
      toast(errorText(err), "bad");
    }
  };
  return (
    <ul className="max-w-lg border-t border-line">
      {state.map((r) => (
        <li key={r.type} className="border-b border-line">
          <label className="flex min-h-16 cursor-pointer items-center justify-between gap-6 py-2.5">
            <span><span className="font-medium">{r.label}</span><span className="block text-sm text-muted">{r.help}</span></span>
            <input type="checkbox" role="switch" checked={r.inApp} onChange={(e) => void toggle(r.type, e.target.checked)} className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-line-strong transition-colors before:block before:size-5 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-text before:transition-transform checked:bg-pitch checked:before:translate-x-[1.375rem]" />
          </label>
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

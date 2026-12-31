"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/field";
import { useToast } from "../ui/toast";

export function LeagueForms({ gameId }: { gameId: number }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [isPublic, setPublic] = useState(false);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  const run = (work: () => Promise<string>) => start(async () => {
    try {
      toast(await work());
      router.refresh();
    } catch (err) {
      toast(errorText(err), "bad");
    }
  });
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { const { data } = await api<{ joinCode: string }>("/api/v1/fantasy/leagues", { body: { gameId, name, isPublic } }); setName(""); return `League started. Its code is ${data.joinCode}.`; }); }}>
        <h3 className="mb-3 text-lg font-semibold">Start a league</h3>
        <Field label="League name"><Input required minLength={3} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-soft"><input type="checkbox" className="size-5 accent-lime" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> Anyone can find and join it</label>
        <Button type="submit" variant="secondary" disabled={pending} className="mt-2">Start league</Button>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { const { data } = await api<{ name: string }>("/api/v1/fantasy/leagues/join", { body: { code } }); setCode(""); return `You joined ${data.name}.`; }); }}>
        <h3 className="mb-3 text-lg font-semibold">Join with a code</h3>
        <Field label="League code"><Input required value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" /></Field>
        <Button type="submit" variant="secondary" disabled={pending} className="mt-3">Join league</Button>
      </form>
    </div>
  );
}

export function JoinButton({ leagueId }: { leagueId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return <Button size="small" variant="secondary" disabled={pending} onClick={() => start(async () => { try { const { data } = await api<{ name: string }>("/api/v1/fantasy/leagues/join", { body: { leagueId } }); toast(`You joined ${data.name}.`); router.refresh(); } catch (err) { toast(errorText(err), "bad"); } })}>Join</Button>;
}

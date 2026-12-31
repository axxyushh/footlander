"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Field, Input, Select, Textarea } from "../ui/field";
import { useToast } from "../ui/toast";

export interface MatchOption {
  id: number;
  label: string;
}

type Kind = "TEXT" | "POLL" | "PREDICTION";
const KINDS: [Kind, string][] = [["TEXT", "Post"], ["POLL", "Poll"], ["PREDICTION", "Prediction"]];
const LIMIT = 1_000;

export function Composer({ signedIn, fixture, competitions, upcoming }: { signedIn: boolean; fixture: (MatchOption & { open: boolean }) | null; competitions: { id: number; name: string }[]; upcoming: MatchOption[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<Kind>("TEXT");
  const [body, setBody] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [match, setMatch] = useState(fixture?.open ? String(fixture.id) : "");
  const [competition, setCompetition] = useState("");
  const [score, setScore] = useState(["", ""]);
  const [error, setError] = useState<string | null>(null);
  if (!signedIn) {
    return (
      <div className="border-y border-line py-5">
        <p className="text-soft">Anyone can read. <Link href="/sign-in?next=/community" className="link text-text">Sign in</Link> to post, vote and predict scores.</p>
      </div>
    );
  }
  const matches = fixture?.open && !upcoming.some((u) => u.id === fixture.id) ? [fixture, ...upcoming] : upcoming;
  const submit = () =>
    start(async () => {
      setError(null);
      try {
        await api("/api/v1/posts", {
          body: {
            kind, body, competitionId: competition ? Number(competition) : null,
            fixtureId: kind === "PREDICTION" ? Number(match) || null : (fixture?.id ?? null),
            ...(kind === "POLL" ? { options: options.filter((o) => o.trim()) } : {}),
            ...(kind === "PREDICTION" ? { homePick: score[0] === "" ? null : Number(score[0]), awayPick: score[1] === "" ? null : Number(score[1]) } : {}),
          },
        });
        setBody("");
        setOptions(["", ""]);
        setScore(["", ""]);
        toast("Posted.");
        router.refresh();
      } catch (err) {
        setError(errorText(err));
      }
    });
  return (
    <form className="border-y border-line py-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div role="radiogroup" aria-label="Type of post" className="mb-4 inline-flex rounded-control border border-line-strong p-0.5">
        {KINDS.map(([k, text]) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("min-h-10 rounded-[3px] px-4 font-medium", kind === k ? "bg-raised text-text" : "text-muted hover:text-text")}>{text}</button>
        ))}
      </div>
      {fixture ? <p className="mb-3 text-soft">About {fixture.label}. <Link href="/community" className="link">Post about something else</Link></p> : null}
      <Field label={kind === "POLL" ? "Question" : kind === "PREDICTION" ? "Your reasoning" : "Your post"}>
        <Textarea value={body} maxLength={LIMIT} required onChange={(e) => setBody(e.target.value)} rows={3} />
      </Field>
      {kind === "POLL" ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {options.map((o, i) => <Field key={i} label={`Option ${i + 1}`}><Input value={o} maxLength={80} required={i < 2} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} /></Field>)}
          {options.length < 6 ? <Button variant="ghost" className="justify-self-start self-end" onClick={() => setOptions([...options, ""])}>Add an option</Button> : null}
        </div>
      ) : null}
      {kind === "PREDICTION" ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_6rem_6rem]">
          <Field label="Match" className="col-span-2 sm:col-span-1">
            <Select value={match} required onChange={(e) => setMatch(e.target.value)}>
              <option value="">Choose a match</option>
              {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </Select>
          </Field>
          {["Home", "Away"].map((side, i) => <Field key={side} label={`${side} goals`}><Input type="number" inputMode="numeric" min={0} max={30} required value={score[i]} onChange={(e) => setScore(score.map((s, j) => (j === i ? e.target.value : s)))} /></Field>)}
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-red">{error}</p> : null}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        {kind !== "PREDICTION" && !fixture ? (
          <Field label="Competition (optional)" className="w-full sm:w-64">
            <Select value={competition} onChange={(e) => setCompetition(e.target.value)}>
              <option value="">None</option>
              {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        ) : <span />}
        <div className="flex items-center gap-4"><span className={cn("text-sm tabular-nums", body.length > LIMIT - 50 ? "text-amber" : "text-muted")}>{body.length} of {LIMIT}</span><Button type="submit" disabled={pending || !body.trim()}>{pending ? "Posting…" : "Post"}</Button></div>
      </div>
    </form>
  );
}

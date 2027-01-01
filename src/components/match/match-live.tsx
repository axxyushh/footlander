"use client";

import { ArrowLeftRight, CircleDot, MonitorPlay, OctagonAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLive } from "@/hooks/use-live";
import { api } from "@/lib/api-client";
import { formatDay, formatMinute } from "@/lib/format";
import type { FixtureDto, LiveState } from "@/server/queries/fixtures";
import { cn } from "@/lib/utils";
import { Crest } from "../ui/badges";
import { Tag } from "../ui/states";
import { Face } from "./face";
import { isPlaying } from "./fixture-row";
import { Freshness } from "./freshness";
import { LocalTime } from "./local-time";

type Event = LiveState["events"][number];
const GOALS = ["GOAL", "PENALTY_GOAL", "OWN_GOAL"];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

function EventIcon({ type }: { type: Event["type"] }) {
  if (GOALS.includes(type)) return <CircleDot className="size-5 text-lime" aria-hidden />;
  if (type === "YELLOW_CARD") return <span aria-hidden className="mx-0.5 block h-5 w-3.5 rounded-[2px] bg-amber" />;
  if (type === "RED_CARD" || type === "SECOND_YELLOW") return <span aria-hidden className="mx-0.5 block h-5 w-3.5 rounded-[2px] bg-red" />;
  if (type === "SUBSTITUTION") return <ArrowLeftRight className="size-4 text-muted" aria-hidden />;
  if (type === "VAR") return <MonitorPlay className="size-4 text-sky" aria-hidden />;
  return <OctagonAlert className="size-4 text-muted" aria-hidden />;
}

function EventText({ e }: { e: Event }) {
  const name = (p: { slug: string; name: string } | null) => (p ? <Link href={`/players/${p.slug}`} className="font-semibold hover:text-lime">{p.name}</Link> : <span className="font-semibold">Unknown player</span>);
  if (GOALS.includes(e.type)) return <>{name(e.player)}<span className="block text-sm text-muted">{e.type === "OWN_GOAL" ? "Own goal" : e.type === "PENALTY_GOAL" ? "Penalty" : e.related ? `Assist ${e.related.name}` : "Goal"}</span></>;
  if (e.type === "SUBSTITUTION") return <>{name(e.player)}<span className="block text-sm text-muted">{e.related ? `for ${e.related.name}` : "comes on"}</span></>;
  const text: Partial<Record<Event["type"], string>> = { YELLOW_CARD: "Yellow card", RED_CARD: "Red card", SECOND_YELLOW: "Second yellow card", PENALTY_MISSED: `Penalty ${e.detail ?? "missed"}`, VAR: `VAR: ${e.detail ?? "check"}` };
  return <>{e.player ? name(e.player) : null}<span className="block text-sm text-muted">{text[e.type] ?? e.detail}</span></>;
}

function Timeline({ state }: { state: LiveState }) {
  const events = [...state.events].reverse();
  if (events.length === 0) {
    return <p className="text-soft">{state.fixture.status === "SCHEDULED" ? "Goals, cards and changes will appear here after kick-off." : "Our sources hold the result of this match but not its events."}</p>;
  }
  return (
    <ol>
      {events.map((e) =>
        e.type === "PERIOD" || e.type === "COMMENTARY" ? (
          <li key={e.id} className="flex items-center gap-4 py-3 text-sm text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{e.detail}{e.homeScore !== null ? ` ${e.homeScore}–${e.awayScore}` : ""}</li>
        ) : (
          <li key={e.id} className={cn("grid grid-cols-[3.25rem_1.5rem_minmax(0,1fr)] items-center gap-x-3 py-2.5 md:grid-cols-[minmax(0,1fr)_1.5rem_3.75rem_1.5rem_minmax(0,1fr)]", GOALS.includes(e.type) && "bg-surface")}>
            <span className="text-center font-display text-lg font-semibold tabular-nums md:col-start-3 md:row-start-1">{formatMinute(e.minute, e.addedMinute)}</span>
            <span className={cn("grid place-items-center md:row-start-1", e.side === "home" ? "md:col-start-2" : "md:col-start-4")}><EventIcon type={e.type} /></span>
            <span className={cn("min-w-0 md:row-start-1", e.side === "home" ? "md:col-start-1 md:text-right" : "md:col-start-5")}>
              <span className={cn("flex items-center gap-3", e.side === "home" && "md:flex-row-reverse")}>
                {e.player ? <Face name={e.player.name} photoUrl={e.player.photoUrl} number={null} team={e.side === "home" ? state.fixture.home : state.fixture.away} className="size-10" /> : null}
                <span className="min-w-0"><EventText e={e} /></span>
              </span>
              <span className="text-sm text-muted md:hidden">{e.side === "home" ? state.fixture.home.shortName : state.fixture.away.shortName}</span>
            </span>
            {GOALS.includes(e.type) && e.homeScore !== null ? <span className="col-start-3 font-display font-semibold tabular-nums text-lime md:col-start-3 md:row-start-2 md:text-center">{e.homeScore}–{e.awayScore}</span> : null}
          </li>
        ),
      )}
    </ol>
  );
}

const STATS: [string, string, string?][] = [
  ["possession", "Possession", "%"], ["xg", "Expected goals"], ["shots", "Shots"], ["shotsOnTarget", "Shots on target"], ["passes", "Passes"], ["passAccuracy", "Pass accuracy", "%"], ["corners", "Corners"],
  ["fouls", "Fouls"], ["foulsCommitted", "Fouls"], ["offsides", "Offsides"], ["tackles", "Tackles"], ["interceptions", "Interceptions"], ["clearances", "Clearances"], ["saves", "Saves"], ["yellowCards", "Yellow cards"], ["redCards", "Red cards"],
];

function withAccuracy(m: Record<string, number> | null): Record<string, number> {
  return m ? { ...m, ...(m.passes && m.passesCompleted !== undefined ? { passAccuracy: (100 * m.passesCompleted) / m.passes } : {}) } : {};
}

function StatBars({ state }: { state: LiveState }) {
  const home = withAccuracy(state.stats.home);
  const away = withAccuracy(state.stats.away);
  const rows = STATS.filter(([k]) => home[k] !== undefined && away[k] !== undefined && !(k === "foulsCommitted" && home.fouls !== undefined));
  if (!rows.length) return <p className="text-soft">{state.fixture.status === "SCHEDULED" ? "Statistics start after kick-off." : "No team statistics were recorded for this match."}</p>;
  const show = (k: string, v: number, unit?: string) => (k === "xg" ? v.toFixed(2) : `${Math.round(v)}${unit ?? ""}`);
  return (
    <div>
      <div className="mb-3 flex justify-between text-sm font-medium"><span className="flex items-center gap-2"><span aria-hidden className="size-2.5 bg-series-1" />{state.fixture.home.name}</span><span className="flex items-center gap-2">{state.fixture.away.name}<span aria-hidden className="size-2.5 bg-series-2" /></span></div>
      <dl className="space-y-3.5">
        {rows.map(([k, label, unit]) => {
          const [h, a] = [home[k]!, away[k]!];
          const total = h + a || 1;
          return (
            <div key={k}>
              <div className="flex items-baseline justify-between tabular-nums">
                <dd className={cn("w-16", h > a ? "font-semibold" : "text-soft")}>{show(k, h, unit)}</dd>
                <dt className="text-[0.9375rem] text-soft">{label}</dt>
                <dd className={cn("w-16 text-right", a > h ? "font-semibold" : "text-soft")}>{show(k, a, unit)}</dd>
              </div>
              <div aria-hidden className="mt-1 flex h-1.5 gap-0.5">
                {h + a ? <><span className="bg-series-1 transition-[width] duration-500" style={{ width: `${(100 * h) / total}%` }} />
                <span className="flex-1 bg-series-2" /></> : <span className="flex-1 bg-line" />}
              </div>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function StatusLine({ f }: { f: FixtureDto }) {
  if (isPlaying(f.status)) return <Tag tone={f.isReplay ? "replay" : "live"}>{f.isReplay ? "Replay" : "Live"}, {f.status === "HALF_TIME" ? "half-time" : (formatMinute(f.minute, f.addedMinute) || f.period)}</Tag>;
  if (f.status === "SCHEDULED") return <span className="text-soft"><LocalTime iso={f.kickoffAt} exact={f.kickoffExact} /></span>;
  return <span className="text-soft">{f.status === "FINISHED" ? (f.homePens !== null ? "After penalties" : (f.period ?? "Full-time")) : cap(f.status.toLowerCase())}</span>;
}

/** Score, timeline and statistics. All three redraw from the same live message. */
export function MatchLive({ initial, actions, nav }: { initial: LiveState; actions: ReactNode; nav?: ReactNode }) {
  const [state, setState] = useState(initial);
  const url = `/api/v1/fixtures/${initial.fixture.id}`;
  // A finished match cannot change under the reader, so it holds no connection open.
  const [follow] = useState(initial.fixture.status !== "FINISHED" && initial.fixture.status !== "CANCELLED");
  const accept = (next: LiveState) => setState((old) => (next.fixture.lastSyncedAt >= old.fixture.lastSyncedAt ? next : old));
  const connection = useLive<{ kind: "match"; state: LiveState }>(follow ? `${url}/stream` : null, (m) => accept(m.state), async () => accept((await api<LiveState>(url)).data));
  const f = state.fixture;
  // Line-ups, cards and changes further down are drawn on the server. Ask for them again when something happens.
  const router = useRouter();
  const seen = useRef(`${initial.events.length}:${initial.fixture.status}`);
  const now = `${state.events.length}:${f.status}`;
  useEffect(() => {
    if (seen.current === now) return;
    seen.current = now;
    router.refresh();
  }, [now, router]);
  const scorers = (side: "home" | "away") => state.events.filter((e) => GOALS.includes(e.type) && (e.type === "OWN_GOAL" ? e.side !== side : e.side === side));
  const team = (t: FixtureDto["home"], side: "home" | "away") => (
    <div className="min-w-0 text-center">
      <Link href={`/teams/${t.slug}`} className="inline-flex max-w-full flex-col items-center gap-3 hover:text-lime"><Crest team={t} size={60} /><span className="max-w-full font-display text-lg font-semibold leading-tight [overflow-wrap:anywhere] sm:text-2xl">{t.name}</span></Link>
      <ul className="mt-2 hidden text-sm text-soft sm:block">{scorers(side).map((e) => <li key={e.id}>{e.player?.name ?? "Unknown"} {formatMinute(e.minute, e.addedMinute)}{e.type === "OWN_GOAL" ? " (own goal)" : e.type === "PENALTY_GOAL" ? " (pen)" : ""}</li>)}</ul>
    </div>
  );
  return (
    <>
      <div className="border-b border-line bg-pitch-ink">
        <div className="wrap py-8">
          <p className="mb-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-soft">
            <Link href={`/competitions/${f.competition.slug}?season=${encodeURIComponent(f.season)}`} className="link">{f.competition.name} {f.season}</Link>
            {f.stage ? <span>{cap(f.stage)}{f.groupName ? `, ${f.groupName}` : ""}</span> : f.matchday ? <span>Matchday {f.matchday}</span> : null}
            {f.isDemo ? <Tag tone="demo">Demo data</Tag> : null}
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3 sm:gap-8">
            {team(f.home, "home")}
            <div className="pt-2 text-center">
              <p className="whitespace-nowrap font-display text-5xl font-bold tabular-nums sm:text-7xl" aria-live="polite" aria-atomic>
                {f.homeGoals !== null ? <>{f.homeGoals}<span className="mx-1 text-muted sm:mx-2" aria-label="to">–</span>{f.awayGoals}</> : <span className="text-3xl text-muted sm:text-5xl">v</span>}
              </p>
              {f.homePens !== null ? <p className="mt-1 text-soft">{f.homePens}–{f.awayPens} on penalties</p> : null}
              <div className="mt-3"><StatusLine f={f} /></div>
            </div>
            {team(f.away, "away")}
          </div>
          {f.isReplay ? <p className="mx-auto mt-6 max-w-xl text-center text-sm text-amber">This is a replay of the match on {f.replayOf ? formatDay(f.replayOf) : "an earlier date"}, played back faster than real time. It is not live football and counts towards nothing.</p> : null}
          <div className="mt-5"><Freshness at={f.lastSyncedAt} connection={connection} playing={isPlaying(f.status)} /></div>
          <div className="mt-5 flex flex-wrap justify-center gap-3">{actions}</div>
        </div>
      </div>
      {nav}
      <div className="wrap grid gap-x-14 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section id="events" className="py-8"><h2 className="mb-4 text-2xl font-semibold">Match events</h2><Timeline state={state} /></section>
        <section id="statistics" className="py-8"><h2 className="mb-4 text-2xl font-semibold">Team statistics</h2><StatBars state={state} /></section>
      </div>
    </>
  );
}

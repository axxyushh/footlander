"use client";

import type { FixtureDto } from "@/server/queries/fixtures";
import { cn } from "@/lib/utils";
import { StatusCell, isPlaying } from "../match/fixture-row";
import { Freshness } from "../match/freshness";
import { useLiveFixtures } from "../match/live-list";
import { LocalTime } from "../match/local-time";
import { Crest } from "../ui/badges";
import { Tag } from "../ui/states";

const Side = ({ team, end }: { team: FixtureDto["home"]; end?: boolean }) => (
  <span className={cn("flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:gap-3.5", end ? "sm:flex-row-reverse sm:text-right" : "sm:text-left")}>
    <Crest team={team} size={40} />
    <span className="w-full min-w-0 font-semibold leading-tight [overflow-wrap:anywhere] sm:w-auto sm:text-xl">{team.name}</span>
  </span>
);

const Named = ({ team }: { team: FixtureDto["home"] }) => <span className="inline-flex min-w-0 items-center gap-2"><Crest team={team} size={20} /><span className="min-w-0">{team.name}</span></span>;

/** Scores only. Anything about the match itself needs an account. */
export function Scoreboard({ initial, next, feed }: { initial: FixtureDto[]; next: FixtureDto[]; feed: boolean }) {
  const { list, connection } = useLiveFixtures(initial);
  const latest = list.map((f) => f.lastSyncedAt).sort().at(-1);
  if (list.length)
    return (
      <>
        <ul aria-label="Matches being played" className="overflow-hidden rounded-panel border border-line bg-canvas">
          {list.map((f) => (
            <li key={f.id} className="border-b border-line px-3 py-5 last:border-b-0 sm:px-6">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 sm:gap-x-8">
                <Side team={f.home} end />
                <span className="text-center">
                  <span className="block font-display text-5xl font-semibold leading-none tabular-nums sm:text-6xl">{f.homeGoals ?? 0}<span className="px-2 align-[0.12em] text-[0.6em] font-normal text-muted">–</span>{f.awayGoals ?? 0}</span>
                  <span className="mt-2 block text-lg"><StatusCell f={f} /></span>
                </span>
                <Side team={f.away} />
              </div>
              <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
                {f.isReplay ? <Tag tone="replay">Replay, not live</Tag> : null}
                {f.isDemo ? <Tag tone="demo">Demo data</Tag> : null}
                {f.competition.name}
              </p>
            </li>
          ))}
        </ul>
        {latest ? <div className="mt-3 flex"><Freshness at={latest} connection={connection} playing={list.some((f) => isPlaying(f.status))} /></div> : null}
      </>
    );
  return (
    <div className="rounded-panel border border-line bg-canvas">
      <p className="border-b border-line px-4 py-6 text-lg sm:px-6">{feed ? "No match is being played right now. Scores appear here by themselves at kick-off." : "Live scores are not switched on for this site yet."}</p>
      {next.length ? (
        <div className="px-4 pb-2 pt-5 sm:px-6">
          <h2 className="text-lg font-semibold">Next kick-offs</h2>
          <ul className="mt-2">
            {next.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line py-3">
                <span className="w-28 shrink-0 text-sm text-soft"><LocalTime iso={f.kickoffAt} exact={f.kickoffExact} mode="both" /></span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-medium"><Named team={f.home} /><span className="text-muted">v</span><Named team={f.away} /></span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

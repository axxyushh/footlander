import Link from "next/link";
import type { FixtureDto } from "@/server/queries/fixtures";
import { cn } from "@/lib/utils";
import { Crest } from "../ui/badges";
import { Tag } from "../ui/states";
import { LocalTime } from "./local-time";

export const isPlaying = (s: FixtureDto["status"]) => s === "LIVE" || s === "HALF_TIME";

export function StatusCell({ f, showDate }: { f: FixtureDto; showDate?: boolean }) {
  if (isPlaying(f.status)) return <span className={cn("font-semibold tabular-nums", f.isReplay ? "text-amber" : "text-lime")}>{f.status === "HALF_TIME" ? "HT" : `${f.minute ?? ""}${f.addedMinute ? `+${f.addedMinute}` : ""}'`}</span>;
  if (f.status === "SCHEDULED") return <LocalTime iso={f.kickoffAt} exact={f.kickoffExact} mode={showDate ? "both" : "time"} />;
  if (f.status === "POSTPONED") return <span className="text-amber">Postponed</span>;
  if (f.status === "CANCELLED") return <span className="text-muted">Cancelled</span>;
  return showDate ? <LocalTime iso={f.kickoffAt} exact={false} mode="date" /> : <span className="text-muted">{f.homePens !== null ? "Pens" : "FT"}</span>;
}

export function FixtureRow({ f, showDate, showCompetition }: { f: FixtureDto; showDate?: boolean; showCompetition?: boolean }) {
  const played = f.homeGoals !== null && f.awayGoals !== null;
  const side = (team: FixtureDto["home"], goals: number | null, pens: number | null, won: boolean) => (
    <span className="flex min-w-0 items-center gap-2.5">
      <Crest team={team} size={20} />
      <span className={cn("min-w-0 flex-1 truncate", played && f.status === "FINISHED" && !won ? "text-soft" : "font-medium")}>{team.name}</span>
      <span className="font-display text-lg font-semibold tabular-nums">
        {goals}
        {pens !== null ? <span className="ml-1 text-sm font-normal text-muted">({pens})</span> : null}
      </span>
    </span>
  );
  const h = (f.homeGoals ?? 0) * 100 + (f.homePens ?? 0);
  const a = (f.awayGoals ?? 0) * 100 + (f.awayPens ?? 0);
  return (
    <Link href={`/matches/${f.id}`} className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-4 border-b border-line px-1 py-3 hover:bg-surface">
      <span className="text-sm text-soft">
        <StatusCell f={f} showDate={showDate} />
      </span>
      <span className="grid min-w-0 gap-1.5">
        {side(f.home, f.homeGoals, f.homePens, h > a)}
        {side(f.away, f.awayGoals, f.awayPens, a > h)}
        {showCompetition || f.isReplay || f.isDemo ? (
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {f.isReplay ? <Tag tone="replay">Replay, not live</Tag> : null}
            {f.isDemo ? <Tag tone="demo">Demo data</Tag> : null}
            {showCompetition ? `${f.competition.name}${f.stage ? `, ${f.stage}` : f.matchday ? `, matchday ${f.matchday}` : ""}` : null}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

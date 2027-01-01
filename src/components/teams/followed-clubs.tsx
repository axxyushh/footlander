import Link from "next/link";
import type { ReactNode } from "react";
import type { MyClub } from "@/server/queries/my-clubs";
import { cn, ordinal } from "@/lib/utils";
import { Form } from "../match/standings";
import { LocalTime } from "../match/local-time";
import { Crest } from "../ui/badges";

/** Each followed club with its details and how it is doing. */
export function FollowedClubs({ clubs, actions }: { clubs: MyClub[]; actions?: (club: MyClub) => ReactNode }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {clubs.map((c) => {
        const opponent = c.next ? (c.next.home.id === c.id ? c.next.away : c.next.home) : null;
        const facts = [
          ["Nickname", c.nickname?.split(",")[0]], ["Founded", c.founded], ["Ground", c.ground?.split(",")[0]], ["Titles", c.titles || null],
        ].filter(([, v]) => v);
        return (
          <li key={c.id} className={cn("min-w-0 rounded-panel border bg-surface p-5", c.favourite ? "border-lime/60" : "border-line")}>
            <div className="flex items-start gap-4">
              <Crest team={c} size={48} />
              <div className="min-w-0 flex-1">
                <h3 className="text-xl font-semibold [overflow-wrap:anywhere]"><Link href={`/teams/${c.slug}`} className="hover:text-lime">{c.name}</Link></h3>
                <p className="text-sm text-soft">{c.favourite ? <span className="font-semibold text-lime">Favourite club. </span> : null}{c.league ? `${c.league.name}${c.league.position ? `, ${ordinal(c.league.position)}` : ""}${c.league.points !== null ? `, ${c.league.points} points from ${c.league.played}` : ""}` : c.kind === "NATIONAL" ? "National team" : "Not in a current table we hold"}</p>
              </div>
              {actions ? <div className="-mr-2 -mt-1 flex shrink-0">{actions(c)}</div> : null}
            </div>
            {facts.length ? <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[0.9375rem]">{facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-sm text-muted">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>)}</dl> : null}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-3 text-sm">
              <span className="text-soft">{c.next && opponent ? <Link href={`/matches/${c.next.id}`} className="hover:text-lime">Next: {opponent.name} {c.next.home.id === c.id ? "at home" : "away"}, <LocalTime iso={c.next.kickoffAt} exact={c.next.kickoffExact} mode="both" /></Link> : "No match scheduled"}</span>
              {c.form ? <Form value={c.form} /> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

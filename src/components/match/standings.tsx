import Link from "next/link";
import type { StandingsGroup } from "@/server/queries/fixtures";
import { cn } from "@/lib/utils";
import { Crest } from "../ui/badges";

const FORM: Record<string, string> = { W: "bg-pitch text-white", D: "bg-line-strong text-text", L: "bg-transparent text-soft ring-1 ring-inset ring-line-strong" };

export function Form({ value }: { value: string | null }) {
  if (!value) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex gap-1" aria-label={`Last matches: ${[...value].map((c) => ({ W: "won", D: "drawn", L: "lost" })[c] ?? c).join(", ")}`}>
      {[...value].map((c, i) => (
        <span key={i} aria-hidden className={cn("grid size-5 place-items-center rounded-[3px] text-xs font-semibold", FORM[c])}>{c}</span>
      ))}
    </span>
  );
}

export function Standings({ groups, highlight }: { groups: StandingsGroup[]; highlight?: number[] }) {
  return (
    <div className="grid gap-8">
      {groups.map((g) => (
        <div key={g.name} className="@container min-w-0">
          {g.name ? <h3 className="mb-2 text-lg font-semibold">{g.name}</h3> : null}
          <div className="scroll-x" tabIndex={0} role="region" aria-label={`Table${g.name ? `, ${g.name}` : ""}`}>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-8"><span className="sr-only">Position</span></th>
                  <th className="text-start">Team</th>
                  <th>P</th><th>W</th><th>D</th><th>L</th>
                  <th className="hidden @min-[32rem]:table-cell">GF</th><th className="hidden @min-[32rem]:table-cell">GA</th><th>GD</th><th>Pts</th>
                  <th className="hidden @min-[44rem]:table-cell">Form</th>
                </tr>
              </thead>
              <tbody>
                {g.table.map((r) => (
                  <tr key={r.id} className={highlight?.includes(r.teamId) ? "bg-surface" : undefined}>
                    <td className="text-muted">{r.position}</td>
                    <td className="text-start">
                      <Link href={`/teams/${r.team.slug}`} className="inline-flex max-w-[9.500rem] items-center gap-2.5 font-medium hover:text-lime sm:max-w-none">
                        <Crest team={r.team} size={18} /><span className="truncate">{r.team.name}</span>
                      </Link>
                      {r.pointsDeducted ? <span className="ml-2 text-xs text-amber">{r.pointsDeducted} pts deducted</span> : null}
                    </td>
                    <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                    <td className="hidden @min-[32rem]:table-cell">{r.goalsFor}</td><td className="hidden @min-[32rem]:table-cell">{r.goalsAgainst}</td>
                    <td>{r.goalsFor - r.goalsAgainst > 0 ? "+" : ""}{r.goalsFor - r.goalsAgainst}</td>
                    <td className="font-semibold text-text">{r.points}</td>
                    <td className="hidden @min-[44rem]:table-cell"><Form value={r.form} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

import Link from "next/link";
import type { FixtureDetail } from "@/server/queries/fixtures";
import { formatMetric } from "@/lib/metrics";

type Row = FixtureDetail["playerStats"][number];

const mark = (p: Row) => [p.goals ? `${p.goals > 1 ? `${p.goals} goals` : "Goal"}` : null, p.assists ? `${p.assists > 1 ? `${p.assists} assists` : "Assist"}` : null, p.yellowCards ? "Yellow" : null, p.redCards ? "Red" : null].filter(Boolean).join(", ");

function List({ title, rows, bench }: { title: string; rows: Row[]; bench?: boolean }) {
  if (!rows.length) return null;
  return (
    <div>
      <h4 className="mb-1 mt-5 text-sm text-muted">{title}</h4>
      <ul className="border-t border-line">
        {rows.map((p) => (
          <li key={p.id} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-2.5 border-b border-line py-2">
            <span className="text-right font-display font-semibold tabular-nums text-muted">{p.shirtNumber ?? ""}</span>
            <span className="min-w-0"><Link href={`/players/${p.player.slug}`} className="font-medium hover:text-lime">{p.player.fullName}</Link><span className="block text-sm text-muted">{bench ? (p.minuteOn !== null ? `On ${p.minuteOn}'` : "Not used") : p.position}</span></span>
            <span className="text-right text-sm text-soft">{mark(p)}{!bench && p.minuteOff !== null && !p.redCards ? <span className="block text-muted">Off {p.minuteOff}&apos;</span> : null}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Lineups({ f }: { f: FixtureDetail }) {
  if (!f.playerStats.length) return <p className="text-soft">{f.status === "SCHEDULED" ? "Line-ups appear about an hour before kick-off, when a live provider is connected." : "Our sources hold no line-ups for this match."}</p>;
  return (
    <div className="grid gap-x-14 gap-y-8 md:grid-cols-2">
      {[f.homeTeam, f.awayTeam].map((t) => {
        const rows = f.playerStats.filter((p) => p.teamId === t.id);
        return (
          <div key={t.id}>
            <h3 className="text-xl font-semibold">{t.name} <span className="font-normal text-muted">{f.teamStats.find((s) => s.teamId === t.id)?.formation}</span></h3>
            <List title="Starting eleven" rows={rows.filter((r) => r.started)} />
            <List title="Bench" rows={rows.filter((r) => !r.started)} bench />
          </div>
        );
      })}
    </div>
  );
}

const COLUMNS = ["minutes", "goals", "assists", "shots", "xg", "keyPasses", "passes", "passesCompleted", "tackles", "interceptions", "duelsWon", "saves"];

export function PlayerTable({ f }: { f: FixtureDetail }) {
  const rows = f.playerStats.filter((p) => p.started || p.minuteOn !== null).map((p) => ({ p, line: { ...(p.metrics as Record<string, number>), minutes: p.minutes, goals: p.goals, assists: p.assists } as Record<string, number | null> }));
  const cols = COLUMNS.filter((c) => rows.some((r) => r.line[c] !== undefined && r.line[c] !== null));
  if (cols.length < 4) return null;
  const LABEL: Record<string, string> = { minutes: "Mins", goals: "Goals", assists: "Assists", shots: "Shots", xg: "xG", keyPasses: "Key passes", passes: "Passes", passesCompleted: "Completed", tackles: "Tackles", interceptions: "Interc.", duelsWon: "Duels won", saves: "Saves" };
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Player statistics">
      <table className="data-table min-w-[52rem]">
        <thead><tr><th className="sticky left-0 bg-canvas text-start">Player</th>{cols.map((c) => <th key={c}>{LABEL[c]}</th>)}</tr></thead>
        <tbody>
          {rows.map(({ p, line }) => (
            <tr key={p.id}>
              <td className="sticky left-0 bg-canvas text-start"><Link href={`/players/${p.player.slug}`} className="font-medium hover:text-lime">{p.player.shortName}</Link> <span className="text-sm text-muted">{p.teamId === f.homeTeamId ? f.homeTeam.shortName : f.awayTeam.shortName}</span></td>
              {cols.map((c) => <td key={c}>{formatMetric(c, line[c])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

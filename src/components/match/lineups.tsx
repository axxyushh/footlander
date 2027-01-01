import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { FixtureDetail } from "@/server/queries/fixtures";
import type { SquadPlayer } from "@/server/queries/teams";
import { lines } from "@/lib/formation";
import { formatMetric } from "@/lib/metrics";
import { Crest } from "../ui/badges";
import { surnameOf } from "../players/kit";
import { Face, type Side } from "./face";

type Row = FixtureDetail["playerStats"][number];
/** When each player came on or went off, and for whom. Some sources record this only as events. */
function changes(f: FixtureDetail) {
  const subs = f.events.filter((e) => e.type === "SUBSTITUTION");
  const on = new Map(subs.flatMap((e) => (e.playerId ? [[e.playerId, { minute: e.minute, other: e.relatedPlayer?.shortName ?? null }] as const] : [])));
  const off = new Map(subs.flatMap((e) => (e.relatedPlayerId ? [[e.relatedPlayerId, { minute: e.minute, other: e.player?.shortName ?? null }] as const] : [])));
  return {
    on: (p: Row) => on.get(p.playerId) ?? (!p.started && p.minuteOn !== null ? { minute: p.minuteOn, other: null } : null),
    off: (p: Row) => off.get(p.playerId) ?? (p.minuteOff !== null && !p.redCards ? { minute: p.minuteOff, other: null } : null),
  };
}
type Changes = ReturnType<typeof changes>;

const Ball = () => (
  <svg viewBox="0 0 16 16" className="size-4" aria-hidden><circle cx="8" cy="8" r="7" fill="#f1f4ef" stroke="#101312" /><path d="m8 4.800 3 2.200-1.100 3.500H6.100L5 7Z" fill="#101312" /></svg>
);

/** Goals, assists and cards, as signs with words for screen readers. */
function Marks({ p }: { p: Row }) {
  const out: ReactNode[] = [];
  if (p.goals) out.push(<span key="g" className="inline-flex items-center gap-0.5 font-semibold"><Ball />{p.goals > 1 ? p.goals : null}<span className="sr-only">{p.goals > 1 ? " goals" : "Goal"}</span></span>);
  if (p.assists) out.push(<span key="a" className="inline-flex h-4 items-center rounded-[3px] bg-sky px-1 text-[0.6875rem] font-bold text-black"><span aria-hidden>A{p.assists > 1 ? p.assists : ""}</span><span className="sr-only">{p.assists > 1 ? `${p.assists} assists` : "Assist"}</span></span>);
  if (p.yellowCards) out.push(<span key="y" className="inline-block h-4 w-3 rounded-[2px] bg-amber"><span className="sr-only">Yellow card</span></span>);
  if (p.redCards) out.push(<span key="r" className="inline-block h-4 w-3 rounded-[2px] bg-red"><span className="sr-only">Red card</span></span>);
  return out.length ? <span className="inline-flex items-center gap-1">{out}</span> : null;
}

const Off = ({ minute }: { minute: number | null }) => <span className="inline-flex items-center text-xs font-semibold text-red"><ArrowDown className="size-3.5" aria-hidden /><span className="sr-only">Off </span>{minute !== null ? `${minute}'` : ""}</span>;
const On = ({ minute }: { minute: number | null }) => <span className="inline-flex items-center text-xs font-semibold text-lime"><ArrowUp className="size-3.5" aria-hidden /><span className="sr-only">On </span>{minute !== null ? `${minute}'` : ""}</span>;

function Eleven({ name, formation, rows, team, change }: { name: string; formation: string | null; rows: Row[][]; team: Side; change: Changes }) {
  return (
    <div className="relative overflow-hidden rounded-panel bg-pitch-ink">
      <svg viewBox="0 0 68 80" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full">
        {[0, 1, 2, 3].map((i) => <rect key={i} y={i * 20} width="68" height="10" className="fill-pitch/10" />)}
        <g fill="none" stroke="rgb(241 244 239 / .22)" vectorEffect="non-scaling-stroke" strokeWidth=".3"><path d="M2 2h64v76H2ZM14 78V60h40v18M24.500 78v-7h19v7M27 60a9 7 0 0 1 14 0M25 2a9 9 0 0 0 18 0" /></g>
      </svg>
      <ol aria-label={`${name} starting eleven${formation ? `, ${formation}` : ""}`} className="relative flex min-h-[33rem] flex-col-reverse justify-between gap-y-3 px-1 py-4 sm:min-h-[37rem] sm:py-5">
        {rows.map((row, i) => (
          <li key={i}>
            <ul className="flex justify-around">
              {row.map((p) => {
                const off = change.off(p);
                return (
                  <li key={p.id} className="min-w-0 flex-1 basis-0 px-0.5" style={{ maxWidth: "7.5rem" }}>
                    <Link href={`/players/${p.player.slug}`} className="group flex flex-col items-center text-center">
                      <span className="relative">
                        <Face name={p.player.shortName} photoUrl={p.player.photoUrl} number={p.shirtNumber} team={team} className="size-12 ring-2 ring-text/80 group-hover:ring-lime sm:size-14" />
                        {p.shirtNumber !== null ? <span className="absolute -bottom-1 -left-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-canvas px-1 text-xs font-bold tabular-nums">{p.shirtNumber}</span> : null}
                        <span className="absolute -right-3 -top-1.5"><Marks p={p} /></span>
                      </span>
                      <span className="mt-1.5 line-clamp-2 max-w-full text-[0.8125rem] font-semibold leading-tight [overflow-wrap:anywhere] group-hover:text-lime sm:text-sm">{surnameOf(p.player.shortName)}</span>
                      {off ? <Off minute={off.minute} /> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PlayerRow({ p, team, note, aside }: { p: Row; team: Side; note: ReactNode; aside?: ReactNode }) {
  return (
    <li className="border-b border-line">
      <Link href={`/players/${p.player.slug}`} className="grid min-h-16 grid-cols-[2.750rem_1.750rem_minmax(0,1fr)_auto] items-center gap-3 py-2 hover:text-lime">
        <Face name={p.player.shortName} photoUrl={p.player.photoUrl} number={p.shirtNumber} team={team} className="size-11" />
        <span className="text-center font-display text-lg font-semibold tabular-nums text-muted">{p.shirtNumber ?? ""}</span>
        <span className="min-w-0"><span className="block truncate font-medium">{p.player.fullName}</span><span className="block truncate text-sm text-muted">{note}</span></span>
        <span className="flex items-center gap-2"><Marks p={p} />{aside}</span>
      </Link>
    </li>
  );
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const role = (p: Row) => (p.position && p.position !== "Substitute" ? cap(p.position) : (p.player.primaryPosition ?? ""));

export function Lineups({ f, squads }: { f: FixtureDetail; squads: SquadPlayer[][] | null }) {
  const teams = [f.homeTeam, f.awayTeam];
  if (!f.playerStats.length) {
    if (f.status !== "SCHEDULED" || !squads?.some((s) => s.length)) return <p className="text-soft">{f.status === "SCHEDULED" ? "Line-ups appear about an hour before kick-off, when a live provider is connected." : "Our sources hold no line-ups for this match. They start with the 2023/24 season, and go back further for World Cups."}</p>;
    return (
      <>
        <p className="mb-6 max-w-prose text-soft">The line-ups are not out yet. These are the players in each squad now, not a prediction of who starts.</p>
        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">{teams.map((t, i) => <Squad key={t.id} team={t} players={squads[i] ?? []} />)}</div>
      </>
    );
  }
  const change = changes(f);
  return (
    <>
      <div className="grid gap-x-10 gap-y-12 lg:grid-cols-2">
        {teams.map((t) => {
          const rows = f.playerStats.filter((p) => p.teamId === t.id);
          const starters = rows.filter((r) => r.started);
          const formation = f.teamStats.find((s) => s.teamId === t.id)?.formation ?? null;
          const shape = lines(starters, formation);
          const bench = rows.filter((r) => !r.started);
          // The World Cup records list only substitutes who played.
          const used = bench.filter((p) => change.on(p) || p.sourceKey === "fjelstul").sort((a, b) => (change.on(a)?.minute ?? 200) - (change.on(b)?.minute ?? 200));
          const unused = bench.filter((p) => !used.includes(p));
          return (
            <div key={t.id} className="min-w-0">
              <h3 className="mb-4 flex items-center gap-3 text-xl font-semibold"><Crest team={t} size={30} /><span className="min-w-0 truncate">{t.name}</span>{formation ? <span className="ml-auto font-normal tabular-nums text-muted">{formation.replace(/-d$/, " diamond")}</span> : null}</h3>
              {shape ? <Eleven name={t.name} formation={formation} rows={shape} team={t} change={change} /> : (
                <ul aria-label={`${t.name} starting eleven`} className="border-t border-line">{starters.map((p) => { const off = change.off(p); return <PlayerRow key={p.id} p={p} team={t} note={role(p)} aside={off ? <Off minute={off.minute} /> : null} />; })}</ul>
              )}
              {used.length ? (
                <>
                  <h4 className="mb-2 mt-7 text-lg font-semibold">Substitutes used</h4>
                  <ul aria-label={`${t.name} substitutes used`} className="border-t border-line">
                    {used.map((p) => { const on = change.on(p); const off = change.off(p); return <PlayerRow key={p.id} p={p} team={t} note={[role(p), on?.other ? `for ${on.other}` : null].filter(Boolean).join(", ")} aside={<><On minute={on?.minute ?? null} />{off ? <Off minute={off.minute} /> : null}</>} />; })}
                  </ul>
                </>
              ) : null}
              {unused.length ? (
                <>
                  <h4 className="mb-3 mt-7 text-lg font-semibold">{f.status === "FINISHED" ? "Stayed on the bench" : "On the bench"}</h4>
                  <ul aria-label={`${t.name} bench`} className="grid grid-cols-2 gap-x-5 gap-y-1">
                    {unused.map((p) => <Small key={p.id} slug={p.player.slug} name={p.player.shortName} photoUrl={p.player.photoUrl} number={p.shirtNumber} note={role(p)} team={t} />)}
                  </ul>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="mt-8 text-sm text-muted">Players stand where their recorded position puts them. A shirt means nobody has published a free photo. <Link href="/photo-credits" className="link">Photo credits</Link></p>
    </>
  );
}

function Small({ slug, name, photoUrl, number, note, team }: { slug: string; name: string; photoUrl: string | null; number: number | null; note: string | null; team: Side }) {
  return (
    <li className="min-w-0">
      <Link href={`/players/${slug}`} className="flex min-h-14 items-center gap-3 hover:text-lime">
        <Face name={name} photoUrl={photoUrl} number={number} team={team} className="size-10" />
        <span className="min-w-0"><span className="block truncate font-medium">{number !== null ? <span className="mr-1.5 tabular-nums text-muted">{number}</span> : null}{name}</span><span className="block truncate text-sm text-muted">{note}</span></span>
      </Link>
    </li>
  );
}

const GROUPS = [["GOALKEEPER", "Goalkeepers"], ["DEFENDER", "Defenders"], ["MIDFIELDER", "Midfielders"], ["FORWARD", "Forwards"], [null, "Position not recorded"]] as const;

function Squad({ team, players }: { team: FixtureDetail["homeTeam"]; players: SquadPlayer[] }) {
  return (
    <div className="min-w-0">
      <h3 className="flex items-center gap-3 text-xl font-semibold"><Crest team={team} size={30} />{team.name}</h3>
      {players.length ? GROUPS.map(([key, title]) => {
        const list = players.filter((p) => p.positionGroup === key);
        return list.length ? (
          <div key={title}>
            <h4 className="mb-1 mt-5 border-b border-line pb-1.5 text-soft">{title}</h4>
            <ul aria-label={`${team.name} ${title.toLowerCase()}`} className="grid grid-cols-2 gap-x-5">{list.map((p) => <Small key={p.id} slug={p.slug} name={p.shortName} photoUrl={p.photoUrl} number={team.kind === "CLUB" ? p.shirtNumber : null} note={p.primaryPosition} team={team} />)}</ul>
          </div>
        ) : null;
      }) : <p className="mt-3 text-soft">Our sources do not list this squad.</p>}
    </div>
  );
}

const COLUMNS = ["minutes", "goals", "assists", "shots", "xg", "keyPasses", "passes", "passesCompleted", "tackles", "interceptions", "duelsWon", "saves"];
const LABEL: Record<string, string> = { minutes: "Mins", goals: "Goals", assists: "Assists", shots: "Shots", xg: "xG", keyPasses: "Key passes", passes: "Passes", passesCompleted: "Completed", tackles: "Tackles", interceptions: "Interc.", duelsWon: "Duels won", saves: "Saves" };

/** One table per team, for everyone who played. */
export function PlayerTable({ f }: { f: FixtureDetail }) {
  const rows = f.playerStats.filter((p) => p.started || p.minuteOn !== null).map((p) => ({ p, line: { ...(p.metrics as Record<string, number>), minutes: p.minutes, goals: p.goals, assists: p.assists } as Record<string, number | null> }));
  const cols = COLUMNS.filter((c) => rows.some((r) => r.line[c] !== undefined && r.line[c] !== null));
  if (cols.length < 4) return <p className="text-soft">Our sources hold no player statistics for this match.</p>;
  return (
    <div className="grid gap-10">
      {[f.homeTeam, f.awayTeam].map((t) => (
        <div key={t.id} className="min-w-0">
          <h3 className="mb-2 flex items-center gap-3 text-lg font-semibold"><Crest team={t} size={24} />{t.name}</h3>
          <div className="scroll-x" tabIndex={0} role="region" aria-label={`${t.name} player statistics`}>
            <table className="data-table" style={{ minWidth: `${11 + cols.length * 4.500}rem` }}>
              <thead><tr><th className="sticky left-0 z-10 bg-canvas text-start">Player</th>{cols.map((c) => <th key={c}>{LABEL[c]}</th>)}</tr></thead>
              <tbody>
                {rows.filter(({ p }) => p.teamId === t.id).map(({ p, line }) => (
                  <tr key={p.id}>
                    <td className="sticky left-0 z-10 bg-canvas text-start"><Link href={`/players/${p.player.slug}`} className="flex items-center gap-2.5 font-medium hover:text-lime"><Face name={p.player.shortName} photoUrl={p.player.photoUrl} number={p.shirtNumber} team={t} className="size-8" /><span className="max-w-24 truncate sm:max-w-none">{p.player.shortName}</span>{!p.started ? <span className="text-sm font-normal text-muted">sub</span> : null}</Link></td>
                    {cols.map((c) => <td key={c}>{formatMetric(c, line[c])}</td>)}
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

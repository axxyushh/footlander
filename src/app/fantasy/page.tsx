import type { Metadata } from "next";
import Link from "next/link";
import { JoinButton, LeagueForms } from "@/components/fantasy/league-forms";
import { SquadBuilder, type BuilderPlayer } from "@/components/fantasy/squad-builder";
import { LocalTime } from "@/components/match/local-time";
import { buttonVariants } from "@/components/ui/button";
import { LinkSelect } from "@/components/ui/link-select";
import { PageHeader, Section, TabLinks } from "@/components/ui/page";
import { DemoTag, EmptyState, Notice } from "@/components/ui/states";
import { plural } from "@/lib/format";
import { cn, plainParams, withParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { rulesSchema } from "@/server/fantasy/rules";
import { getGame, getMyTeam, leaderboard, openGameweek, type TableEntry } from "@/server/fantasy/service";

export const metadata: Metadata = { title: "Fantasy football", description: "Free fantasy football scored from verified match events. Pick a squad, set a captain and play in leagues with friends." };
const TABS = [["team", "My team"], ["points", "Points"], ["leagues", "Leagues"], ["table", "Overall table"], ["rules", "Rules"]] as const;

function Table({ rows, mine, week }: { rows: TableEntry[]; mine?: string; week: string }) {
  return rows.length ? (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Leaderboard">
      <table className="data-table"><thead><tr><th className="w-12">Rank</th><th className="text-start">Team</th><th>{week}</th><th>Total</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.teamId} className={cn(r.teamId === mine && "bg-surface")}><td>{r.rank}</td><td className="text-start"><span className="font-medium">{r.team}</span> <Link href={`/u/${r.handle}`} className="text-sm text-muted hover:text-text">{r.manager}</Link></td><td>{r.week}</td><td className="font-semibold">{r.total}</td></tr>)}</tbody></table>
    </div>
  ) : <p className="text-soft">No teams yet.</p>;
}

export default async function FantasyPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const games = await db.fantasyGame.findMany({ orderBy: [{ isDemo: "asc" }, { id: "desc" }], select: { slug: true, name: true } });
  const game = await getGame(raw.game);
  if (!game) return <div className="wrap"><PageHeader title="Fantasy football" /><EmptyState title="No game is open">A fantasy game starts when a league season with fixtures is loaded. Run npm run fantasy:setup.</EmptyState></div>;
  const viewer = await getViewer();
  const team = viewer ? await getMyTeam(viewer.id, game.id) : null;
  const open = openGameweek(game);
  const tab = TABS.find(([t]) => t === raw.tab)?.[0] ?? "team";
  const rules = rulesSchema.parse(game.rules);
  const total = team?.scores.reduce((s, x) => s + x.points, 0) ?? 0;
  return (
    <div className="wrap">
      <PageHeader title="Fantasy football" aside={games.length > 1 ? <LinkSelect className="w-60" label="Game" name="game" path="/fantasy" params={{ ...raw, game: game.slug }} options={games.map((g) => ({ value: g.slug, label: g.name }))} /> : null}>
        <span className="flex flex-wrap items-center gap-2">{game.name}. Free to play, no prizes, no payments. <DemoTag show={game.isDemo} /></span>
      </PageHeader>
      <dl className="flex flex-wrap gap-x-10 gap-y-4 border-t border-line py-5">
        {team ? <><div><dd className="font-display text-3xl font-semibold">{total}</dd><dt className="text-sm text-muted">{team.name}, total points</dt></div></> : null}
        {open ? <><div><dd className="font-display text-3xl font-semibold">{open.number}</dd><dt className="text-sm text-muted">Next gameweek</dt></div><div><dd className="font-display text-3xl font-semibold"><LocalTime iso={open.deadline.toISOString()} /></dd><dt className="text-sm text-muted">Deadline</dt></div></> : <div><dd className="font-display text-3xl font-semibold">Finished</dd><dt className="text-sm text-muted">All gameweeks played</dt></div>}
      </dl>
      <TabLinks label="Fantasy sections" items={TABS.map(([t, text]) => ({ href: withParams("/fantasy", { game: raw.game }, { tab: t === "team" ? null : t }), text, active: t === tab }))} />
      <div className="pt-6">{tab === "team" ? <MyTeam /> : tab === "points" ? <Points /> : tab === "leagues" ? <Leagues /> : tab === "table" ? <Overall /> : <RulesTab />}</div>
    </div>
  );

  async function MyTeam() {
    if (!viewer) return <EmptyState title="Sign in to pick a team" action={<Link href="/sign-in?next=/fantasy" className={buttonVariants()}>Sign in</Link>}>You get {game!.budget.toFixed(0)}m to spend on 15 players from {game!.season.competition.name}.</EmptyState>;
    if (!open && !team) return <EmptyState title="This season has finished">Points and tables are still here to look at.</EmptyState>;
    const picks = team?.picks ?? [];
    const players = await db.fantasyPlayer.findMany({ where: { gameId: game!.id, playerId: { in: picks.map((p) => p.playerId) } }, include: { player: { select: { shortName: true } } } });
    const teams = await db.team.findMany({ where: { id: { in: (await db.fantasyPlayer.findMany({ where: { gameId: game!.id }, distinct: ["teamId"], select: { teamId: true } })).map((t) => t.teamId) } }, orderBy: { name: "asc" } });
    const squad = picks.flatMap((k): BuilderPlayer[] => {
      const p = players.find((x) => x.playerId === k.playerId);
      const club = teams.find((t) => t.id === p?.teamId);
      return p ? [{ playerId: p.playerId, name: p.player.shortName, position: p.position, teamId: p.teamId, team: club?.shortName ?? "", colour: club?.colour ?? null, altColour: club?.altColour ?? null, price: p.price, starter: k.isStarter, bench: k.benchOrder }] : [];
    });
    const started = team ? await db.fantasyPick.count({ where: { teamId: team.id, gameweek: { deadline: { lte: new Date() } } } }) : 0;
    return <SquadBuilder key={team?.id ?? "new"} gameId={game!.id} budget={game!.budget} teams={teams.map((t) => ({ id: t.id, name: t.name }))} team={team ? { id: team.id, name: team.name } : null} initial={squad} captain={picks.find((p) => p.isCaptain)?.playerId ?? null} vice={picks.find((p) => p.isVice)?.playerId ?? null} deadline={(open?.deadline ?? new Date()).toISOString()} freeTransfers={started ? rules.freeTransfers : null} locked={!open} />;
  }

  async function Points() {
    if (!team) return <EmptyState title="No points yet">Pick a team first. Points arrive once matches finish and their events are verified.</EmptyState>;
    const latest = team.scores.at(-1);
    if (!latest) return <EmptyState title="Waiting for the first results">{open ? `Your squad starts scoring in gameweek ${open.number}. ` : ""}Points are added after a match has finished, from its recorded events.</EmptyState>;
    const gw = team.scores.find((s) => String(s.gameweek.number) === raw.week) ?? latest;
    const picks = await db.fantasyPick.findMany({ where: { teamId: team.id, gameweekId: gw.gameweekId }, include: { player: { select: { fullName: true, slug: true } } } });
    const ledger = await db.fantasyPoint.findMany({ where: { gameweekId: gw.gameweekId, playerId: { in: picks.map((p) => p.playerId) } } });
    const LABEL: Record<string, string> = { appearance: "played", sixtyMinutes: "60 minutes", goal: "goal", assist: "assist", cleanSheet: "clean sheet", threeSaves: "3 saves", twoConceded: "2 conceded", yellowCard: "yellow card", redCard: "red card", ownGoal: "own goal", penaltyMissed: "penalty missed" };
    return (
      <Section title={`Gameweek ${gw.gameweek.number}: ${plural(gw.points, "point")}`} aside={<LinkSelect className="w-44" label="Gameweek" name="week" path="/fantasy" params={{ ...raw, week: String(gw.gameweek.number) }} options={team.scores.map((s) => ({ value: String(s.gameweek.number), label: `Gameweek ${s.gameweek.number}` }))} />}>
        <ul className="border-t border-line">
          {picks.sort((a, b) => Number(b.isStarter) - Number(a.isStarter) || (a.benchOrder ?? 0) - (b.benchOrder ?? 0)).map((p) => {
            const mine = ledger.filter((l) => l.playerId === p.playerId);
            const byRule = [...Map.groupBy(mine, (l) => l.rule)].map(([rule, list]) => ({ rule, q: list.reduce((s, l) => s + l.quantity, 0), pts: list.reduce((s, l) => s + l.points, 0) })).filter((x) => x.pts !== 0);
            return <li key={p.playerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-2.5"><span className="min-w-0"><Link className="font-medium hover:text-lime" href={`/players/${p.player.slug}`}>{p.player.fullName}</Link>{p.isCaptain ? <span className="text-sm text-lime"> captain</span> : p.isVice ? <span className="text-sm text-muted"> vice-captain</span> : null}{!p.isStarter ? <span className="text-sm text-muted"> bench</span> : null}<span className="block text-sm text-muted">{byRule.map((x) => `${x.q > 1 ? `${x.q} × ` : ""}${LABEL[x.rule] ?? x.rule} ${x.pts > 0 ? "+" : ""}${x.pts}`).join(", ") || "Did not play"}</span></span><span className="font-display text-xl font-semibold tabular-nums">{mine.reduce((s, l) => s + l.points, 0)}</span></li>;
          })}
        </ul>
        <p className="mt-3 text-sm text-muted">The captain counts double in the total. {gw.transferHit ? `Extra transfers cost ${-gw.transferHit} points.` : ""}</p>
      </Section>
    );
  }

  async function Leagues() {
    const [mine, pub] = await Promise.all([
      team ? db.fantasyLeague.findMany({ where: { gameId: game!.id, members: { some: { teamId: team.id } } }, include: { _count: { select: { members: true } } } }) : [],
      db.fantasyLeague.findMany({ where: { gameId: game!.id, isPublic: true, ...(team ? { members: { none: { teamId: team.id } } } : {}) }, include: { _count: { select: { members: true } } }, orderBy: { members: { _count: "desc" } }, take: 20 }),
    ]);
    const chosen = mine.find((l) => l.id === raw.league);
    const rows = chosen ? await leaderboard(game!.id, { leagueId: chosen.id, take: 100 }) : [];
    return (
      <>
        {chosen ? <Section title={chosen.name} aside={<span className="text-soft">Code <strong className="text-text">{chosen.joinCode}</strong></span>}><Table rows={rows} mine={team?.id} week="Latest week" /></Section> : null}
        <Section title="Your leagues">{mine.length ? <ul className="border-t border-line">{mine.map((l) => <li key={l.id} className="flex min-h-14 items-center justify-between gap-4 border-b border-line"><Link href={withParams("/fantasy", { game: raw.game }, { tab: "leagues", league: l.id })} className="link font-medium">{l.name}</Link><span className="text-sm text-muted">{plural(l._count.members, "team")}, {l.isPublic ? "public" : "private"}</span></li>)}</ul> : <p className="text-soft">{team ? "You have not joined a league yet." : "Pick a team first, then start or join a league."}</p>}</Section>
        {team ? <Section title="Start or join"><LeagueForms gameId={game!.id} /></Section> : null}
        {pub.length ? <Section title="Public leagues"><ul className="border-t border-line">{pub.map((l) => <li key={l.id} className="flex min-h-14 items-center justify-between gap-4 border-b border-line"><span className="font-medium">{l.name}<span className="block text-sm font-normal text-muted">{plural(l._count.members, "team")}</span></span>{team ? <JoinButton leagueId={l.id} /> : null}</li>)}</ul></Section> : null}
      </>
    );
  }

  async function Overall() {
    const weeks = await db.fantasyGameweek.findMany({ where: { gameId: game!.id, scores: { some: {} } }, orderBy: { number: "desc" } });
    const week = weeks.find((w) => String(w.number) === raw.week);
    const rows = await leaderboard(game!.id, { gameweekId: week?.id, take: 100 });
    return <Section title={week ? `Gameweek ${week.number}` : "Season"} aside={weeks.length ? <LinkSelect className="w-48" label="Show" name="week" path="/fantasy" params={raw} any="Whole season" options={weeks.map((w) => ({ value: String(w.number), label: `Gameweek ${w.number}` }))} /> : null}><Table rows={rows} mine={team?.id} week={week ? "Points" : "Latest week"} /></Section>;
  }

  function RulesTab() {
    const lines: [string, string][] = [
      ["Playing any time", `${rules.appearance}`], ["Playing 60 minutes or more", `${rules.sixtyMinutes} more`], ["Goal by a goalkeeper or defender", `${rules.goal.DEFENDER}`], ["Goal by a midfielder", `${rules.goal.MIDFIELDER}`], ["Goal by a forward", `${rules.goal.FORWARD}`], ["Assist", `${rules.assist}`],
      ["Clean sheet, goalkeeper or defender, 60 minutes", `${rules.cleanSheet.DEFENDER}`], ["Clean sheet, midfielder, 60 minutes", `${rules.cleanSheet.MIDFIELDER}`], ["Every 3 saves", `${rules.threeSaves}`], ["Every 2 goals conceded, goalkeeper or defender", `${rules.twoConceded.DEFENDER}`], ["Yellow card", `${rules.yellowCard}`], ["Red card", `${rules.redCard}`], ["Own goal", `${rules.ownGoal}`], ["Penalty missed", `${rules.penaltyMissed}`],
    ];
    return (
      <div className="grid gap-x-14 lg:grid-cols-2">
        <Section title="Points"><table className="data-table"><thead><tr><th className="text-start">For</th><th>Points</th></tr></thead><tbody>{lines.map(([k, v]) => <tr key={k}><td className="text-start !whitespace-normal text-soft">{k}</td><td className="font-semibold">{v}</td></tr>)}</tbody></table></Section>
        <Section title="How it works">
          <ul className="max-w-prose list-disc space-y-2 pl-5 text-soft">
            <li>Pick 15 players for {game!.budget.toFixed(0)}m: 2 goalkeepers, 5 defenders, 5 midfielders and 3 forwards, with no more than 3 from one club.</li>
            <li>Start 11 with one goalkeeper, at least 3 defenders, 2 midfielders and a forward. Your captain scores double. If the captain does not play, the vice-captain does.</li>
            <li>A starter who does not play is replaced from the bench, in order, if the formation stays legal.</li>
            <li>You get {rules.freeTransfers} free transfer a gameweek once your first gameweek has begun. Each extra one costs {-rules.extraTransfer} points.</li>
            <li>Prices are set once, from goals, assists, clean sheets and minutes over this season and last.</li>
          </ul>
          <div className="mt-6"><Notice title="Where points come from" tone="line">Only finished matches count, scored on our server from recorded events. If a source later corrects a match, the difference is added as a new entry, so every change can be traced.</Notice></div>
        </Section>
      </div>
    );
  }
}

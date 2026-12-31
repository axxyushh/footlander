import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FixtureRow } from "@/components/match/fixture-row";
import { Leaders } from "@/components/match/leaders";
import { Standings } from "@/components/match/standings";
import { Sources } from "@/components/provenance";
import { Crest, Flag } from "@/components/ui/badges";
import { LinkSelect } from "@/components/ui/link-select";
import { PageHeader, Pagination, Section, TabLinks } from "@/components/ui/page";
import { DemoTag, EmptyState } from "@/components/ui/states";
import { WatchButton } from "@/components/watch-button";
import { plainParams, withParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { getCompetition, seasonLeaders } from "@/server/queries/competitions";
import { getStandings, listFixtures } from "@/server/queries/fixtures";
import { watched } from "@/server/queries/watchlist";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };
const TABS = [["overview", "Overview"], ["fixtures", "Fixtures"], ["results", "Results"], ["stats", "Statistics"], ["history", "History"]] as const;
const PER_PAGE = 40;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCompetition((await params).slug);
  return c ? { title: c.name, description: `${c.name} table, fixtures, results, top scorers and past seasons.`, openGraph: { title: `${c.name} | Footlander` } } : { title: "Competition not found" };
}

export default async function CompetitionPage({ params, searchParams }: Props) {
  const c = await getCompetition((await params).slug);
  if (!c) notFound();
  const raw = await plainParams(searchParams);
  const season = c.seasons.find((s) => s.label === raw.season) ?? c.seasons.find((s) => s.isCurrent) ?? c.seasons[0];
  const path = `/competitions/${c.slug}`;
  const viewer = await getViewer();
  const watching = await watched(viewer?.id, "COMPETITION", [c.id]);
  const tab = TABS.find(([t]) => t === raw.tab)?.[0] ?? "overview";
  if (!season) return <div className="wrap"><PageHeader title={c.name} /><EmptyState title="No seasons loaded" /></div>;
  const page = Math.max(1, Number(raw.page) || 1);
  const standings = await getStandings(season.id);

  return (
    <div className="wrap">
      <PageHeader title={c.name} aside={<WatchButton entityType="COMPETITION" entityId={c.id} name={c.name} initial={watching.has(c.id)} signedIn={Boolean(viewer)} />}>
        <span className="flex flex-wrap items-center gap-2.5"><Flag code={c.countryCode} /> {c.country}, {c.gender === "WOMEN" ? "women's" : "men's"} football <DemoTag show={c.isDemo} /></span>
      </PageHeader>
      <LinkSelect className="max-w-56" label="Season" name="season" path={path} params={{ ...raw, season: season.label }} options={c.seasons.map((s) => ({ value: s.label, label: s.label }))} />
      <div className="mt-5"><TabLinks label="Competition sections" items={TABS.map(([t, text]) => ({ href: withParams(path, raw, { tab: t === "overview" ? null : t, page: null }), text, active: t === tab }))} /></div>
      {tab === "overview" ? <Overview /> : tab === "stats" ? <Stats /> : tab === "history" ? <History /> : <Matches kind={tab} />}
      <Sources keys={[season.sourceKey, ...standings.flatMap((g) => g.table.map((t) => t.sourceKey))]} />
    </div>
  );

  async function Overview() {
    const [next, latest, scorers, assists] = await Promise.all([
      listFixtures({ seasonId: season!.id, isReplay: false, status: { in: ["SCHEDULED", "LIVE", "HALF_TIME"] }, kickoffAt: { gte: new Date(Date.now() - 4 * 3600_000) } }, { take: 5 }),
      listFixtures({ seasonId: season!.id, isReplay: false, status: "FINISHED" }, { take: 5, order: "desc" }),
      seasonLeaders(season!.id, "goals"),
      seasonLeaders(season!.id, "assists"),
    ]);
    return (
      <div className="grid gap-x-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <Section title={c!.kind === "INTERNATIONAL" ? "Groups" : "Table"}>{standings.length ? <Standings groups={standings} /> : <p className="text-soft">No table was published for this season. Knockout-only editions have none.</p>}</Section>
        </div>
        <div>
          {next.length ? <Section title="Next">{next.map((f) => <FixtureRow key={f.id} f={f} showDate />)}</Section> : null}
          {latest.length ? <Section title={next.length ? "Latest" : "Final matches"}>{latest.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition={c!.kind !== "LEAGUE"} />)}</Section> : null}
          <Section title="Top scorers"><Leaders rows={scorers} unit="goals" /></Section>
          <Section title="Most assists"><Leaders rows={assists} unit="assists" /></Section>
        </div>
      </div>
    );
  }

  async function Matches({ kind }: { kind: "fixtures" | "results" }) {
    const where = { seasonId: season!.id, isReplay: false, status: kind === "results" ? ("FINISHED" as const) : { not: "FINISHED" as const } };
    const [list, total] = await Promise.all([listFixtures(where, { take: PER_PAGE, skip: (page - 1) * PER_PAGE, order: kind === "results" ? "desc" : "asc" }), db.fixture.count({ where })]);
    const heading = (f: (typeof list)[number]) => f.stage && c!.kind !== "LEAGUE" ? [f.stage[0]!.toUpperCase() + f.stage.slice(1), f.groupName].filter(Boolean).join(", ") : f.matchday ? `Matchday ${f.matchday}` : "Other matches";
    const groups: { title: string; list: typeof list }[] = [];
    for (const f of list) {
      const title = heading(f);
      if (groups.at(-1)?.title === title) groups.at(-1)!.list.push(f);
      else groups.push({ title, list: [f] });
    }
    if (!list.length) return <EmptyState title={kind === "results" ? "No results yet" : "No matches left to play"} className="mt-8">{kind === "fixtures" ? "This season is complete. Results has every match." : "Matches appear here once they finish."}</EmptyState>;
    return (
      <>
        {groups.map((g, i) => (
          <Section key={i} title={g.title}><div className="grid gap-x-10 lg:grid-cols-2">{g.list.map((f) => <FixtureRow key={f.id} f={f} showDate />)}</div></Section>
        ))}
        <Pagination path={path} params={raw} page={page} pageCount={Math.ceil(total / PER_PAGE)} />
      </>
    );
  }

  async function Stats() {
    const teams = standings.flatMap((g) => g.table).map((t) => ({ ...t, m: t.metrics as Record<string, number> }));
    const rows = [...new Map(teams.map((t) => [t.teamId, t])).values()].filter((t) => t.played > 0);
    const has = (k: string) => rows.some((r) => r.m[k] !== undefined);
    const columns = ([["shots", "Shots"], ["shotsOnTarget", "On target"], ["corners", "Corners"], ["fouls", "Fouls"], ["yellowCards", "Yellows"], ["redCards", "Reds"], ["cleanSheets", "Clean sheets"]] as const).filter(([k]) => has(k));
    return (
      <Section title="Team statistics">
        {rows.length ? (
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Team statistics">
            <table className="data-table min-w-[46rem]">
              <thead><tr><th className="text-start">Team</th><th>Goals per match</th><th>Conceded per match</th>{columns.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
              <tbody>
                {rows.sort((a, b) => b.goalsFor / b.played - a.goalsFor / a.played).map((r) => (
                  <tr key={r.id}>
                    <td className="text-start"><Link href={`/teams/${r.team.slug}`} className="inline-flex items-center gap-2 font-medium hover:text-lime"><Crest team={r.team} size={18} />{r.team.name}</Link></td>
                    <td>{(r.goalsFor / r.played).toFixed(2)}</td><td>{(r.goalsAgainst / r.played).toFixed(2)}</td>
                    {columns.map(([k]) => <td key={k}>{r.m[k] ?? "–"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-soft">No team totals for this season.</p>}
      </Section>
    );
  }

  async function History() {
    const winners = await db.teamSeason.findMany({ where: { season: { competitionId: c!.id, isCurrent: false }, groupName: "", position: 1 }, include: { team: true } });
    const trophies = await db.achievement.findMany({ where: { season: { competitionId: c!.id }, teamId: { not: null } }, include: { team: true } });
    const finals = c!.kind === "LEAGUE" ? [] : await db.fixture.findMany({ where: { competitionId: c!.id, isReplay: false, status: "FINISHED", stage: { equals: "final", mode: "insensitive" } }, include: { homeTeam: true, awayTeam: true } });
    const finalWinner = (id: number) => {
      const f = finals.filter((x) => x.seasonId === id);
      if (f.length !== 1) return undefined;
      const { homeTeam, awayTeam, homeGoals, awayGoals, homePens, awayPens } = f[0]!;
      const diff = (homeGoals ?? 0) - (awayGoals ?? 0) || (homePens ?? 0) - (awayPens ?? 0);
      return diff > 0 ? homeTeam : diff < 0 ? awayTeam : undefined;
    };
    // Finishing first in a league phase is not winning a cup, so only leagues use the table.
    const championOf = (id: number) => trophies.find((t) => t.seasonId === id)?.team ?? finalWinner(id) ?? (c!.kind === "LEAGUE" ? winners.find((w) => w.seasonId === id)?.team : undefined);
    return (
      <Section title="Seasons">
        <ul className="grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
          {c!.seasons.map((s) => {
            const champion = s.isCurrent && s.endDate && s.endDate > new Date() ? undefined : championOf(s.id);
            return (
              <li key={s.id} className="flex min-h-14 items-center justify-between gap-4 border-b border-line">
                <Link href={withParams(path, {}, { season: s.label })} className="link font-medium">{s.label}</Link>
                {champion ? <Link href={`/teams/${champion.slug}`} className="inline-flex items-center gap-2 text-soft hover:text-lime"><Crest team={champion} size={18} />{champion.name}</Link> : null}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-muted">{c!.kind === "LEAGUE" ? "League winners are the team that finished first in our table." : "Winners are shown where a source records them."}</p>
      </Section>
    );
  }
}

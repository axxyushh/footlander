import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/community/follow-button";
import { FixtureRow } from "@/components/match/fixture-row";
import { Form, Standings } from "@/components/match/standings";
import { kitColour } from "@/components/players/kit";
import { Sources } from "@/components/provenance";
import { FavouriteButton } from "@/components/teams/favourite-button";
import { ClubStory } from "@/components/teams/club-story";
import { Crest, Flag } from "@/components/ui/badges";
import { LinkSelect } from "@/components/ui/link-select";
import { Section, TabLinks } from "@/components/ui/page";
import { DemoTag, EmptyState } from "@/components/ui/states";
import { WatchButton } from "@/components/watch-button";
import { ageOn, formatNumber, plural } from "@/lib/format";
import { plainParams, withParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { getStandings, listFixtures } from "@/server/queries/fixtures";
import { foundedIn, getSquad, getTeam, getTeamSeasons } from "@/server/queries/teams";
import { watched } from "@/server/queries/watchlist";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };
const TABS = [["overview", "Overview"], ["about", "About"], ["squad", "Squad"], ["matches", "Matches"], ["history", "Seasons"]] as const;
const LINES = [["GOALKEEPER", "Goalkeepers"], ["DEFENDER", "Defenders"], ["MIDFIELDER", "Midfielders"], ["FORWARD", "Forwards"], [null, "Position not recorded"]] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTeam((await params).slug);
  return t ? { title: t.name, description: `${t.name}: history, titles, squad, form, fixtures, results and past seasons.`, openGraph: { title: `${t.name} | Footlander` } } : { title: "Team not found" };
}

export default async function TeamPage({ params, searchParams }: Props) {
  const team = await getTeam((await params).slug);
  if (!team) notFound();
  const raw = await plainParams(searchParams);
  const path = `/teams/${team.slug}`;
  // National teams have no article here. Their honours are under Seasons.
  const tabs = TABS.filter(([t]) => t !== "about" || team.kind === "CLUB");
  const tab = tabs.find(([t]) => t === raw.tab)?.[0] ?? "overview";
  const viewer = await getViewer();
  const mine = { OR: [{ homeTeamId: team.id }, { awayTeamId: team.id }], isReplay: false };
  const [watching, seasons, follow, recent] = await Promise.all([
    watched(viewer?.id, "TEAM", [team.id]),
    getTeamSeasons(team.id),
    viewer ? db.follow.count({ where: { userId: viewer.id, targetType: "TEAM", targetId: String(team.id) } }) : 0,
    listFixtures({ ...mine, status: "FINISHED" }, { take: 5, order: "desc" }),
  ]);
  const form = [...recent].reverse().map((f) => {
    const diff = ((f.homeGoals ?? 0) - (f.awayGoals ?? 0)) * (f.home.id === team.id ? 1 : -1);
    return diff > 0 ? "W" : diff < 0 ? "L" : "D";
  }).join("");
  const facts = [
    ["Country", team.kind === "CLUB" ? team.country : null], ["City", team.city], ["Founded", foundedIn(team)],
    ["Stadium", team.stadium ? `${team.stadium}${team.stadiumCapacity ? ` (${formatNumber(team.stadiumCapacity)})` : ""}` : null], ["Manager", team.managerName ?? team.profile?.coach],
  ].filter(([, v]) => v);
  return (
    <>
      <div className="border-b border-line" style={{ background: `linear-gradient(100deg, color-mix(in oklab, ${kitColour(team.colour, "#2b6a49")} 26%, var(--color-canvas)), var(--color-canvas) 60%)` }}>
        <div className="wrap flex flex-wrap items-center gap-x-8 gap-y-5 py-10">
          <Crest team={team} size={92} />
          <div className="min-w-0 flex-[1_1_15rem]">
            <DemoTag show={team.isDemo} />
            <h1 className="text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">{team.name}</h1>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
              {facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="flex items-center gap-2 font-medium">{k === "Country" ? <Flag code={team.countryCode} /> : null}{v}</dd></div>)}
              {form ? <div><dt className="text-sm text-muted">Last five</dt><dd className="mt-0.5"><Form value={form} /></dd></div> : null}
            </dl>
          </div>
          <div className="flex flex-wrap gap-3">
            <WatchButton entityType="TEAM" entityId={team.id} name={team.name} initial={watching.has(team.id)} signedIn={Boolean(viewer)} />
            {team.kind === "CLUB" && viewer ? <FavouriteButton clubId={team.id} name={team.name} initial={viewer.favouriteClubId === team.id} /> : null}
            <FollowButton key={String(Boolean(follow))} targetType="TEAM" targetId={String(team.id)} name={team.name} initial={Boolean(follow)} signedIn={Boolean(viewer)} />
          </div>
        </div>
      </div>
      <div className="wrap">
        <div className="pt-5"><TabLinks label="Team sections" items={tabs.map(([t, text]) => ({ href: withParams(path, {}, { tab: t === "overview" ? null : t }), text, active: t === tab }))} /></div>
        {tab === "overview" ? <Overview /> : tab === "about" ? <ClubStory team={team} /> : tab === "squad" ? <Squad /> : tab === "matches" ? <Matches /> : <History />}
        <Sources keys={[team.sourceKey, tab === "about" && team.profile ? team.profile.sourceKey : null, ...seasons.slice(0, 5).map((s) => s.sourceKey)]} />
      </div>
    </>
  );

  async function Overview() {
    const current = seasons.filter((s) => s.season.isCurrent);
    const main = current.find((s) => s.season.competition.kind === "LEAGUE") ?? current[0];
    const [next, table] = await Promise.all([listFixtures({ ...mine, status: { in: ["SCHEDULED", "LIVE", "HALF_TIME"] }, kickoffAt: { gte: new Date(Date.now() - 4 * 3600_000) } }, { take: 5 }), main ? getStandings(main.seasonId) : []]);
    const m = (main?.metrics ?? {}) as Record<string, number>;
    const stats = main ? ([["Position", main.position], ["Points", main.points], ["Goals scored", main.goalsFor], ["Goals conceded", main.goalsAgainst], ["Shots", m.shots], ["On target", m.shotsOnTarget], ["Clean sheets", m.cleanSheets], ["Yellow cards", m.yellowCards]] as const).filter(([, v]) => v !== undefined && v !== null) : [];
    const group = table.find((g) => g.table.some((t) => t.teamId === team!.id));
    return (
      <div className="grid gap-x-12 lg:grid-cols-2">
        <div>
          <Section title="Next matches">{next.length ? next.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />) : <p className="text-soft">Nothing scheduled in the competitions we hold.</p>}</Section>
          <Section title="Latest results">{recent.length ? recent.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />) : <p className="text-soft">No results recorded.</p>}</Section>
        </div>
        <div>
          {main ? (
            <Section title={`${main.season.competition.name} ${main.season.label}`}>
              <dl className="mb-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">{stats.map(([k, v]) => <div key={k}><dd className="font-display text-3xl font-semibold tabular-nums">{v}</dd><dt className="text-sm text-muted">{k}</dt></div>)}</dl>
              {group ? <Standings groups={[group]} highlight={[team!.id]} /> : null}
            </Section>
          ) : <Section title="Current season"><p className="text-soft">This team is not in a current table. Seasons has past ones.</p></Section>}
        </div>
      </div>
    );
  }

  async function Squad() {
    const squad = await getSquad(team!.id, team!.kind);
    if (!squad.length) return <EmptyState title="No current squad" className="mt-8">Our sources do not list present players for this team. Seasons shows who scored in past seasons.</EmptyState>;
    return (
      <>
        {team!.kind === "NATIONAL" ? <p className="mt-6 text-soft">Players picked in the last 13 months.</p> : null}
        {LINES.map(([key, title]) => {
          const list = squad.filter((p) => p.positionGroup === key);
          return list.length ? (
            <Section key={title} title={title}>
              <ul className="grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
                {list.map((p) => (
                  <li key={p.id} className="border-b border-line">
                    <Link href={`/players/${p.slug}`} className="grid min-h-16 grid-cols-[2.500rem_minmax(0,1fr)] items-center gap-3 py-2.5 hover:text-lime">
                      <span className="text-center font-display text-2xl font-semibold tabular-nums text-muted">{team!.kind === "CLUB" ? (p.shirtNumber ?? "–") : ""}{team!.kind === "NATIONAL" ? <Flag code={p.nationalityCode} /> : null}</span>
                      <span className="min-w-0"><span className="block truncate font-medium">{p.fullName}</span><span className="flex items-center gap-2 truncate text-sm text-muted">{team!.kind === "CLUB" ? <Flag code={p.nationalityCode} name={p.nationality} className="h-3 w-4" /> : null}{[p.primaryPosition, ageOn(p.birthDate?.toISOString()) ? `age ${ageOn(p.birthDate?.toISOString())}` : null, team!.kind === "NATIONAL" ? p.currentTeam?.name : null].filter(Boolean).join(", ")}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null;
        })}
      </>
    );
  }

  async function Matches() {
    const years = [...new Set((await db.fixture.findMany({ where: mine, distinct: ["seasonId"], select: { season: { select: { startYear: true } } } })).map((f) => f.season.startYear))].sort((a, b) => b - a);
    const year = Number(raw.season) || years[0];
    const list = await listFixtures({ ...mine, season: { startYear: year } }, { take: 100, order: "desc" });
    return (
      <Section title="Matches" aside={<LinkSelect className="w-44" label="Season" name="season" path={path} params={{ ...raw, season: String(year) }} options={years.map((y) => ({ value: String(y), label: team!.kind === "CLUB" ? `${y}/${String((y + 1) % 100).padStart(2, "0")}` : String(y) }))} />}>
        <div className="grid gap-x-10 lg:grid-cols-2">{list.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />)}</div>
      </Section>
    );
  }

  async function History() {
    const [scorers] = await Promise.all([
      db.$queryRaw<{ slug: string; name: string; goals: number; apps: number }[]>`SELECT p.slug, p."fullName" AS name, sum(s.goals)::int AS goals, sum(s.appearances)::int AS apps FROM "PlayerSeasonStats" s JOIN "Player" p ON p.id = s."playerId" WHERE s."teamId" = ${team!.id} GROUP BY p.id HAVING sum(s.goals) > 0 ORDER BY goals DESC, apps LIMIT 15`,
    ]);
    return (
      <div className="grid gap-x-12 lg:grid-cols-2">
        <div>
          {team!.kind === "NATIONAL" && team!.achievements.length ? <Section title="Honours"><ul className="divide-y divide-line border-y border-line">{team!.achievements.map((a) => <li key={a.id} className="flex justify-between py-2.5"><span>{a.title}</span><span className="tabular-nums text-muted">{a.year}</span></li>)}</ul></Section> : null}
          <Section title="Season by season">
            {seasons.length ? (
              <div className="scroll-x" tabIndex={0} role="region" aria-label="Seasons">
                <table className="data-table"><thead><tr><th className="text-start">Season</th><th className="text-start">Competition</th><th>Pos</th><th>P</th><th>Pts</th><th>GD</th></tr></thead>
                  <tbody>{seasons.map((s) => <tr key={s.id}><td className="text-start"><Link className="link" href={`/competitions/${s.season.competition.slug}?season=${encodeURIComponent(s.season.label)}`}>{s.season.label}</Link></td><td className="text-start text-soft">{s.season.competition.name}{s.groupName ? `, ${s.groupName}` : ""}</td><td>{s.position}</td><td>{s.played}</td><td>{s.points}</td><td>{s.goalsFor - s.goalsAgainst}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <p className="text-soft">No tables recorded.</p>}
          </Section>
        </div>
        <Section title="Top scorers in our data">
          {scorers.length ? <ol className="divide-y divide-line border-y border-line">{scorers.map((p) => <li key={p.slug} className="flex items-center justify-between py-2.5"><Link href={`/players/${p.slug}`} className="font-medium hover:text-lime">{p.name}</Link><span className="text-soft"><strong className="text-text">{p.goals}</strong> in {plural(p.apps, "match", "matches")}</span></li>)}</ol> : <p className="text-soft">No goals recorded.</p>}
        </Section>
      </div>
    );
  }
}

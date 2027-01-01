import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { GitCompareArrows } from "lucide-react";
import { SeasonBars } from "@/components/charts/season-chart";
import { FollowButton } from "@/components/community/follow-button";
import { FixtureRow } from "@/components/match/fixture-row";
import { DefensiveMap, HeatMap, NoCoordinates, PassMap, ShotMap, TouchMap } from "@/components/pitch/maps";
import { CardStage } from "@/components/players/card-stage";
import { PortraitStage } from "@/components/players/portrait";
import { Kit, kitColour, surnameOf } from "@/components/players/kit";
import { PercentileBars } from "@/components/players/percentiles";
import { ScopeSelect } from "@/components/players/scope-select";
import { Sources } from "@/components/provenance";
import { Crest, Flag } from "@/components/ui/badges";
import { buttonVariants } from "@/components/ui/button";
import { Section, TabLinks } from "@/components/ui/page";
import { EmptyState, DemoTag, Tag } from "@/components/ui/states";
import { Explain } from "@/components/ui/tooltip";
import { WatchButton } from "@/components/watch-button";
import { ageOn, formatDay, formatMinute, formatMoney, formatNumber, plural, POSITION_LABEL, seasonText } from "@/lib/format";
import { formatMetric, isPer90able, METRIC, metricsFor, per90, sumRows } from "@/lib/metrics";
import { first, withParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { getPlayerActions } from "@/server/queries/actions";
import { listFixtures } from "@/server/queries/fixtures";
import { goalFilters, searchGoals } from "@/server/queries/goals";
import { getLiveAppearance, getMatchLog, getPercentiles, getPlayer, getSeasonRows, inScope, type Scope } from "@/server/queries/players";
import type { Spell } from "@/server/ingest/wikitext";
import { watched } from "@/server/queries/watchlist";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };
const TABS = [["overview", "Overview"], ["pitch", "Pitch maps"], ["matches", "Matches and goals"], ["career", "Career"]] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getPlayer((await params).slug);
  if (!p) return { title: "Player not found" };
  const description = `${p.fullName}: ${[p.positionGroup && POSITION_LABEL[p.positionGroup], p.currentTeam?.name, p.nationality].filter(Boolean).join(", ")}. Season statistics, percentiles, shot maps, goals and career history.`;
  return { title: p.fullName, description, openGraph: { title: `${p.fullName} | Footlander`, description, type: "profile" }, alternates: { canonical: `/players/${p.slug}` } };
}

export default async function PlayerPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const player = await getPlayer(slug);
  if (!player) notFound();
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, first(v)])) as Record<string, string | undefined>;
  const path = `/players/${player.slug}`;
  const all = await getSeasonRows(player.id);
  const scope: Scope = { season: Number(raw.season) || undefined, competition: raw.competition, team: raw.team };
  const rows = all.filter((r) => inScope(r, scope));
  // A shared link can hold a combination that no longer exists. Drop it rather than show an empty profile.
  if (rows.length === 0 && all.length > 0 && (scope.season || scope.competition || scope.team)) redirect(path);
  const tab = TABS.find(([t]) => t === raw.tab)?.[0] ?? "overview";

  const viewer = await getViewer();
  const [watching, live, follow] = await Promise.all([
    watched(viewer?.id, "PLAYER", [player.id]),
    getLiveAppearance(player.id),
    viewer ? db.follow.count({ where: { userId: viewer.id, targetType: "PLAYER", targetId: String(player.id) } }) : 0,
  ]);
  const totals = sumRows(rows);
  const career = sumRows(all);
  const position = player.positionGroup;
  const whole = player.career?.apps != null ? player.career : null;
  const team = player.currentTeam ?? player.career?.clubTeam ?? player.nationalTeam;
  const atClub = player.currentTeam ?? player.career?.clubTeam;
  const age = ageOn(player.birthDate?.toISOString());
  const yearHasLeague = new Set(all.filter((r) => r.season.competition.kind !== "INTERNATIONAL").map((r) => r.startYear));
  const yearText = (y: number) => (yearHasLeague.has(y) ? seasonText(y) : String(y));
  const inSeason = all.filter((r) => !scope.season || r.startYear === scope.season);
  const uniq = <T,>(items: T[], key: (t: T) => string) => [...new Map(items.map((i) => [key(i), i])).values()];
  const scopeText = [scope.season ? yearText(scope.season) : "All seasons we hold", scope.competition ? rows[0]?.season.competition.name : null, scope.team ? rows[0]?.team.name : null].filter(Boolean).join(", ");
  const keeper = position === "GOALKEEPER";
  const headline: [string, string][] = [
    ["Apps", whole ? formatNumber(whole.apps!) : formatMetric("appearances", career.line.appearances)],
    keeper && career.line.cleanSheets !== undefined ? ["Clean sheets", `${career.line.cleanSheets}${whole ? "+" : ""}`] : ["Goals", whole ? formatNumber(whole.goals!) : formatMetric("goals", career.line.goals)],
    ["Assists", `${formatMetric("assists", career.line.assists)}${whole && career.line.assists !== undefined ? "+" : ""}`],
  ];
  const facts = ([
    ["Born", player.birthDate ? `${formatDay(player.birthDate.toISOString())}${age !== null ? ` (${age})` : ""}` : null],
    ["Nationality", player.nationality ? <span key="n" className="inline-flex items-center gap-2"><Flag code={player.nationalityCode} />{player.nationality}</span> : null],
    ["Position", player.primaryPosition ?? (position ? POSITION_LABEL[position] : null)],
    ["Also plays", player.otherPositions.length ? player.otherPositions.join(", ") : null],
    ["Shirt number", player.shirtNumber ? String(player.shirtNumber) : null],
    ["Height", player.heightCm ? `${player.heightCm} cm` : null],
    ["Weight", player.weightKg ? `${player.weightKg} kg` : null],
    ["Preferred foot", player.preferredFoot],
  ] as [string, ReactNode][]).filter(([, value]) => Boolean(value));
  const sources = [player.sourceKey, player.career?.sourceKey, ...rows.map((r) => r.sourceKey)];

  const card = (
    <CardStage
      card={{ name: player.fullName, surname: surnameOf(player.fullName), number: player.shirtNumber, team: team?.name ?? "Unattached", position: player.primaryPosition ?? (position ? POSITION_LABEL[position]! : "Player"), colour: kitColour(team?.colour, "#2b6a49"), trim: kitColour(team?.altColour, "#dfe8e1"), stats: headline }}
      fallback={<div className="grid h-[21rem] place-items-center rounded-panel border border-line bg-surface sm:h-[25rem]"><Kit colour={team?.colour} altColour={team?.altColour} number={player.shirtNumber} surname={surnameOf(player.fullName)} className="w-56" /></div>}
    />
  );

  return (
    <>
      <div className="border-b border-line" style={{ background: `linear-gradient(100deg, color-mix(in oklab, ${kitColour(team?.colour, "#2b6a49")} 24%, var(--color-canvas)), var(--color-canvas) 62%)` }}>
        <div className="wrap grid items-center gap-x-12 gap-y-6 py-8 md:grid-cols-[20rem_minmax(0,1fr)]">
          {player.photoUrl && player.photoPage ? <PortraitStage photo={player.photoUrl} name={player.fullName} credit={<>Photo: {player.photoCredit}, <a href={player.photoPage} className="link" rel="noopener license">{player.photoLicence}, Wikimedia Commons</a></>} card={card} /> : card}
          <div className="min-w-0">
            <DemoTag show={player.isDemo} />
            <h1 className="mt-1 text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-6xl">{player.fullName}</h1>
            {!atClub && player.career ? <p className="mt-3 text-lg">{player.career.club ?? "No present club"}</p> : null}
            {atClub || (team && !player.career) ? (
              <p className="mt-3 text-lg">
                <Link href={`/teams/${team!.slug}`} className="inline-flex min-h-11 items-center gap-2.5 hover:text-lime">
                  <Crest team={team!} size={26} /> {atClub ? team!.name : `${team!.name} (club not in our data)`}
                </Link>
              </p>
            ) : null}
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              <WatchButton entityType="PLAYER" entityId={player.id} name={player.fullName} initial={watching.has(player.id)} signedIn={Boolean(viewer)} />
              <Link href={`/compare?players=${player.slug}`} className={buttonVariants({ variant: "secondary" })}><GitCompareArrows aria-hidden /> Compare</Link>
              <FollowButton targetType="PLAYER" targetId={String(player.id)} name={player.fullName} initial={Boolean(follow)} signedIn={Boolean(viewer)} />
            </div>
          </div>
        </div>
      </div>

      <div className="wrap">
        {live ? (
          <Link href={`/matches/${live.fixtureId}`} className="mt-6 block border-l-4 border-lime bg-surface px-4 py-3 hover:bg-raised">
            <span className="flex flex-wrap items-center gap-3">
              <Tag tone="live">Live, {live.fixture.minute}&apos;</Tag>
              <span className="font-semibold">{live.fixture.homeTeam.name} {live.fixture.homeGoals}–{live.fixture.awayGoals} {live.fixture.awayTeam.name}</span>
              <DemoTag show={live.fixture.isDemo} />
            </span>
            <span className="mt-1 block text-soft">
              So far in this match: {[`${live.minutes ?? 0} min`, plural(live.goals, "goal"), live.assists !== null ? plural(live.assists, "assist") : null, ...["shots", "passes", "tackles"].map((k) => { const v = (live.metrics as Record<string, number>)[k]; return v === undefined ? null : `${v} ${METRIC[k]!.label.toLowerCase()}`; })].filter(Boolean).join(", ")}. Not yet included in the totals below.
            </span>
          </Link>
        ) : null}

        <div className="pt-6">
          <TabLinks label="Player sections" items={TABS.map(([t, text]) => ({ href: withParams(path, raw, { tab: t === "overview" ? null : t }), text, active: t === tab }))} />
        </div>

        {all.length === 0 ? (
          <EmptyState title="No season statistics" className="mt-8">Our sources list {player.fullName} but hold no season totals. Goals and honours may still appear under Career.</EmptyState>
        ) : (
          <div className="pt-6">
            <ScopeSelect
              path={path}
              params={raw}
              seasons={uniq(all, (r) => String(r.startYear)).map((r) => ({ value: String(r.startYear), label: yearText(r.startYear) }))}
              competitions={uniq(inSeason, (r) => r.season.competition.slug).map((r) => ({ value: r.season.competition.slug, label: r.season.competition.name }))}
              teams={uniq(inSeason, (r) => r.team.slug).map((r) => ({ value: r.team.slug, label: r.team.name }))}
            />
          </div>
        )}

        {tab === "overview" && all.length > 0 ? <Overview /> : null}
        {tab === "pitch" ? <PitchTab /> : null}
        {tab === "matches" ? <MatchesTab /> : null}
        {tab === "career" ? <CareerTab /> : null}
        <Sources keys={sources} asOf={player.currentTeamAsOf?.toISOString()} />
      </div>
    </>
  );

  async function Overview() {
    const metrics = metricsFor(position).filter((m) => totals.line[m.key] !== undefined);
    const groups = [...new Set(metrics.map((m) => m.group))];
    const years = [...new Map(all.filter((r) => inScope(r, { ...scope, season: undefined })).map((r) => [r.startYear, 0])).keys()].sort((a, b) => a - b);
    const chart = years.map((y) => {
      const { line, partial } = sumRows(all.filter((r) => inScope(r, { ...scope, season: y })));
      // xG for the league alone beside goals from every competition would look like overperformance.
      const whole = (key: string) => (partial.includes(key) ? null : (line[key] ?? null));
      return { name: yearText(y), goals: line.goals ?? 0, assists: whole("assists"), xg: whole("xg"), cleanSheets: line.cleanSheets ?? null };
    });
    const series = keeper ? [{ key: "cleanSheets", label: "Clean sheets" }] : [{ key: "goals", label: "Goals" }, ...(chart.some((c) => c.xg !== null) ? [{ key: "xg", label: "Expected goals" }] : []), ...(chart.some((c) => c.assists !== null) ? [{ key: "assists", label: "Assists" }] : [])];
    const reference = [...rows].filter((r) => r.minutes).sort((a, b) => b.startYear - a.startYear || b.minutes! - a.minutes!)[0];
    const percentiles = reference && position ? await getPercentiles(player!.id, reference.seasonId, position) : null;
    const c = player!.career;
    const coverOf = (key: string): string | null => {
      const ratio = METRIC[key]?.ratio;
      const part = totals.cover[ratio ? ratio[1] : key];
      if (!part || !totals.line.appearances || part.appearances >= totals.line.appearances) return null;
      return `In ${formatNumber(part.appearances)} of ${plural(totals.line.appearances, "match", "matches")}${key === "xg" ? `, with ${plural(part.goals, "goal")}` : ""}`;
    };
    const rate = (key: string): number | null => {
      const part = totals.cover[key];
      if (!part) return totals.partial.includes("minutes") ? null : per90(totals.line, key);
      return part.minutes ? (totals.line[key]! * 90) / part.minutes : null;
    };
    return (
      <>
        {c && !scope.season && !scope.competition && !scope.team && (whole || c.caps !== null) ? (
          <Section title={whole ? "Whole career" : "For the national team"}>
            <div className="scroll-x" tabIndex={0} role="region" aria-label="Whole career">
              <table className="data-table max-w-xl">
                <thead><tr><th className="text-start">Played for</th><th>Apps</th><th>Goals</th></tr></thead>
                <tbody>
                  {whole ? <tr><th scope="row" className="text-start !font-normal !text-soft">Clubs, all competitions</th><td>{formatNumber(whole.clubApps!)}</td><td>{formatNumber(whole.clubGoals!)}</td></tr> : null}
                  {c.caps !== null ? <tr><th scope="row" className="text-start !font-normal !text-soft">Country, senior team</th><td>{formatNumber(c.caps)}</td><td>{formatNumber(c.capGoals ?? 0)}</td></tr> : null}
                  {whole && c.caps !== null ? <tr><th scope="row" className="text-start">Total</th><td className="font-semibold">{formatNumber(whole.apps!)}</td><td className="font-semibold">{formatNumber(whole.goals!)}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <p className="mt-3 max-w-prose text-sm text-muted">From <a href={c.pageUrl} rel="noopener" className="link">Wikipedia</a>, CC BY-SA 4.0{whole && c.asOf ? `, club matches to ${formatDay(c.asOf.toISOString())}` : ""}. The figures below cover only the competitions we hold{whole ? ", so they are lower" : ", not a whole career"}.</p>
          </Section>
        ) : null}
        <Section title={`Statistics: ${scopeText}`}>
          <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
            {groups.map((g) => (
              <div key={g} className="min-w-0">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col" className="text-start font-display !text-lg !font-semibold !text-text">{g}</th>
                      <th scope="col">Total</th>
                      <th scope="col">Per 90</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.filter((m) => m.group === g).map((m) => (
                      <tr key={m.key}>
                        <th scope="row" className="text-start !whitespace-normal !text-[0.9375rem] !font-normal !text-soft">
                          {m.label}
                          {m.help ? <> <Explain label={m.label}>{m.help}</Explain></> : null}
                          {coverOf(m.key) ? <span className="block text-[0.8125rem] leading-snug text-muted">{coverOf(m.key)}</span> : null}
                        </th>
                        <td className="font-semibold">{formatMetric(m.key, totals.line[m.key])}</td>
                        <td className="text-muted">{isPer90able(m.key) ? formatMetric(m.key, rate(m.key), true) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          {totals.partial.length ? <p className="mt-4 max-w-prose text-sm text-muted">Some figures were not recorded in every match. Those rows say how many matches they cover, and their per-90 rate uses only those.</p> : null}
        </Section>
        {chart.length > 1 ? (
          <Section title={keeper ? "Clean sheets by season" : "Goal contributions by season"}>
            {series.some((x) => x.key === "xg") && chart.some((c) => c.xg === null) ? <p className="mb-3 text-sm text-muted">Expected goals appear only for seasons where every competition in the selection has them. Choose one league to see more.</p> : null}
            <SeasonBars data={chart} series={series} label={`${series.map((s) => s.label).join(", ")} for ${player!.fullName} by season`} />
          </Section>
        ) : null}
        <Section title="Compared with others in the role">
          {percentiles && position ? <PercentileBars result={percentiles} position={position} /> : <p className="max-w-prose text-soft">Not enough to compare. Percentiles need recorded minutes, a quarter of the busiest player&apos;s playing time, and at least ten others in the same position and competition.</p>}
        </Section>
      </>
    );
  }

  async function PitchTab() {
    const { actions, matches, truncated } = await getPlayerActions(player!.id, scope);
    const shots = actions.filter((a) => a.type === "SHOT");
    const passes = actions.filter((a) => a.type === "PASS");
    const touches = actions.filter((a) => a.type !== "CARRY");
    const full = passes.length > 0;
    const covered = await db.fixture.count({ where: { isReplay: false, actions: { some: { playerId: player!.id, type: "PASS" } } } });
    return (
      <Section title={`Pitch maps: ${scopeText}`} aside={<p className="text-sm text-muted">{matches ? `${plural(matches, "match", "matches")} with location data${truncated ? ", latest actions shown" : ""}` : ""}</p>}>
        {!full && covered > 0 ? <p className="mb-6 text-soft">Passes and touches were located in {plural(covered, "other match", "other matches")}. Choose “All seasons we hold” to include them.</p> : null}
        <div className="grid gap-x-10 gap-y-12 lg:grid-cols-2">
          {shots.length ? <ShotMap shots={shots} /> : <NoCoordinates what="shots" />}
          {full ? <HeatMap actions={touches} matches={new Set(passes.map((p) => p.teamId)).size ? matches : 0} /> : <NoCoordinates what="touches, so no heatmap" />}
          {full ? <PassMap passes={passes} /> : <NoCoordinates what="passes" />}
          {full ? <TouchMap actions={touches} /> : null}
          {full ? <DefensiveMap actions={actions} /> : <NoCoordinates what="defensive actions" />}
        </div>
      </Section>
    );
  }

  async function MatchesTab() {
    const [log, goals, upcoming] = await Promise.all([
      getMatchLog(player!.id, scope, 25),
      searchGoals(goalFilters.parse({ player: player!.id, season: scope.season, competition: scope.competition, team: scope.team, pageSize: 25 })),
      player!.currentTeamId && !scope.season ? listFixtures({ isReplay: false, status: "SCHEDULED", kickoffAt: { gte: new Date() }, OR: [{ homeTeamId: player!.currentTeamId }, { awayTeamId: player!.currentTeamId }] }, { take: 3 }) : [],
    ]);
    return (
      <>
        {upcoming.length ? <Section title="Next matches">{upcoming.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />)}</Section> : null}
        <Section title={`Match log: ${scopeText}`} aside={log.total ? <span className="text-sm text-muted">{log.total > log.rows.length ? `Latest ${log.rows.length} of ${log.total}` : plural(log.total, "match", "matches")}</span> : null}>
          {log.rows.length ? (
            <div className="scroll-x" tabIndex={0} role="region" aria-label="Match log">
              <table className="data-table min-w-[44rem]">
                <thead><tr><th className="text-start">Date</th><th className="text-start">Match</th><th className="text-start">Competition</th><th>Mins</th><th>Goals</th><th>Assists</th><th>Shots</th><th>Cards</th></tr></thead>
                <tbody>
                  {log.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="text-start text-muted">{formatDay(r.fixture.kickoffAt.toISOString())}</td>
                      <td className="text-start"><Link className="link" href={`/matches/${r.fixtureId}`}>{r.fixture.homeTeam.shortName} {r.fixture.homeGoals}–{r.fixture.awayGoals} {r.fixture.awayTeam.shortName}</Link></td>
                      <td className="text-start text-muted">{r.fixture.competition.name}</td>
                      <td>{r.minutes ?? "–"}</td><td>{r.goals || ""}</td><td>{r.assists || ""}</td><td>{(r.metrics as Record<string, number>).shots ?? "–"}</td>
                      <td>{[r.yellowCards ? "Yellow" : null, r.redCards ? "Red" : null].filter(Boolean).join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No match log for this selection">Line-ups are loaded for recent seasons and World Cups. Season totals above can reach further back.</EmptyState>}
        </Section>
        <Section title={`Goals: ${scopeText}`} aside={goals.total > goals.goals.length ? <Link className="link text-soft" href={withParams("/goals", {}, { player: player!.id })}>All {goals.total} goals</Link> : null}>
          {goals.goals.length ? (
            <div className="scroll-x" tabIndex={0} role="region" aria-label="Goals">
              <table className="data-table min-w-[40rem]">
                <thead><tr><th className="text-start">Date</th><th className="text-start">Goal</th><th className="text-start">Match</th><th className="text-start">Type</th><th>xG</th></tr></thead>
                <tbody>
                  {goals.goals.map((g) => (
                    <tr key={g.id}>
                      <td className="text-start text-muted">{formatDay(g.scoredOn.toISOString())}</td>
                      <td className="text-start"><Link className="link" href={`/goals/${g.id}`}>{formatMinute(g.minute, g.addedMinute) || "Time unknown"}</Link></td>
                      <td className="text-start">{g.fixture.homeTeam.shortName} {g.fixture.homeGoals}–{g.fixture.awayGoals} {g.fixture.awayTeam.shortName}</td>
                      <td className="text-start text-soft">{g.type}</td><td>{g.xg?.toFixed(2) ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-soft">No goals recorded in this selection.</p>}
        </Section>
      </>
    );
  }

  async function CareerTab() {
    const spells = (player!.career?.spells ?? []) as unknown as Spell[];
    const Spells = () => (
      <>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Clubs played for">
          <table className="data-table">
            <thead><tr><th className="text-start">Years</th><th className="text-start">Club</th><th>League apps</th><th>Goals</th></tr></thead>
            <tbody>{spells.map((s, i) => <tr key={i}><td className="whitespace-nowrap text-start text-muted">{s.years}</td><td className="text-start font-medium">{s.club}{s.loan ? <span className="font-normal text-muted"> (loan)</span> : null}</td><td>{s.apps ?? "–"}</td><td>{s.goals ?? "–"}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">League matches only. From <a href={player!.career!.pageUrl} rel="noopener" className="link">Wikipedia</a>, CC BY-SA 4.0.</p>
      </>
    );
    return (
      <>
        {player!.biography ? <Section title="Biography"><p className="max-w-prose text-soft">{player!.biography}</p>{player!.biographySource ? <p className="mt-2 text-sm text-muted">Source: {player!.biographySource}</p> : null}</Section> : null}
        <Section title="Season by season">
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Season by season">
            <table className="data-table min-w-[44rem]">
              <thead><tr><th className="text-start">Season</th><th className="text-start">Team</th><th className="text-start">Competition</th><th>Apps</th><th>Starts</th><th>Mins</th><th>Goals</th><th>Assists</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="text-start"><Link className="link" href={withParams(path, {}, { season: r.startYear, competition: r.season.competition.slug })}>{r.season.label}</Link></td>
                    <td className="text-start"><Link href={`/teams/${r.team.slug}`} className="inline-flex items-center gap-2 hover:text-lime"><Crest team={r.team} size={16} />{r.team.name}</Link></td>
                    <td className="text-start text-muted">{r.season.competition.name}</td>
                    <td>{r.appearances}</td><td>{r.starts ?? "–"}</td><td>{r.minutes?.toLocaleString("en-GB") ?? "–"}</td><td className="font-semibold">{r.goals}</td><td>{r.assists ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
        <div className="grid gap-x-12 lg:grid-cols-2">
          <Section title="Honours and awards">
            {player!.achievements.length ? <ul className="divide-y divide-line border-y border-line">{player!.achievements.map((a) => <li key={a.id} className="flex justify-between gap-4 py-2.5"><span>{a.title}</span><span className="tabular-nums text-muted">{a.year}</span></li>)}</ul> : <p className="text-soft">None recorded. Our sources list honours for World Cups only, so this is not a full record.</p>}
          </Section>
          <Section title="Clubs played for">
            {spells.length ? <Spells /> : player!.teamHistory.length ? (
              <ol className="border-l border-line-strong pl-5">
                {player!.teamHistory.map((h) => (
                  <li key={h.id} className="relative pb-5 before:absolute before:-left-[1.5625rem] before:top-2 before:size-2 before:rounded-full before:bg-pitch">
                    <Link href={`/teams/${h.team.slug}`} className="inline-flex items-center gap-2 font-medium hover:text-lime"><Crest team={h.team} size={18} />{h.team.name}</Link>
                    <span className="block text-sm text-muted">{formatDay(h.fromDate.toISOString())} to {h.toDate ? formatDay(h.toDate.toISOString()) : "now"}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-soft">No club spells recorded.</p>}
            {!spells.length && player!.teamHistory.length ? <p className="text-sm text-muted">Dates are first and last matchday squads in the competitions we hold, not contract dates.</p> : null}
          </Section>
        </div>
        {player!.marketValues.length ? <Section title="Market value" aside={<DemoTag show={player!.marketValues.some((v) => v.isDemo)} />}><SeasonBars data={player!.marketValues.map((v) => ({ name: formatDay(v.date.toISOString()), value: v.amount / 1e6 }))} series={[{ key: "value", label: "Value (€ million)" }]} label="Market value over time" /></Section> : null}
        {player!.transfers.length ? (
          <Section title="Transfers and club changes">
            <ul className="divide-y divide-line border-y border-line">
              {player!.transfers.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                  <span>{t.fromTeam?.name ?? "Unknown club"} to <strong>{t.toTeam?.name ?? "unknown club"}</strong></span>
                  <span className="flex items-center gap-3 text-sm text-muted">
                    <DemoTag show={t.isDemo} />
                    {t.status === "RUMOUR" ? <Tag tone="rumour">Rumour</Tag> : t.status === "OBSERVED" ? <Tag>Seen in squads</Tag> : <Tag>Confirmed</Tag>}
                    {t.feeAmount ? formatMoney(t.feeAmount, t.feeCurrency ?? "EUR") : null}
                    {formatDay(t.date.toISOString())}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {player!.career?.pageUrl ?? player!.wikipediaUrl ? <p className="pb-6"><a href={player!.career?.pageUrl ?? player!.wikipediaUrl!} rel="noopener" className="link text-soft">{player!.fullName} on Wikipedia</a></p> : null}
      </>
    );
  }
}

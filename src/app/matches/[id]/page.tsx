import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShotMap, NoCoordinates, PassNetworkMap } from "@/components/pitch/maps";
import { FixtureRow } from "@/components/match/fixture-row";
import { Lineups, PlayerTable } from "@/components/match/lineups";
import { MatchLive } from "@/components/match/match-live";
import { Standings } from "@/components/match/standings";
import { Sources } from "@/components/provenance";
import { buttonVariants } from "@/components/ui/button";
import { Section } from "@/components/ui/page";
import { MatchWatch } from "@/components/match/match-watch";
import { formatDay, formatNumber } from "@/lib/format";
import { getViewer } from "@/server/auth/viewer";
import { buildPassNetwork, getFixtureActions } from "@/server/queries/actions";
import { getFixture, getStandings, headToHead, toLiveState } from "@/server/queries/fixtures";
import { mailConfigured } from "@/server/mail/outbox";
import { getSquad } from "@/server/queries/teams";
import { emailsFor } from "@/server/queries/watchlist";

type Props = { params: Promise<{ id: string }> };
const load = async (params: Props["params"]) => {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 && id < 2 ** 31 ? getFixture(id) : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const f = await load(params);
  if (!f) return { title: "Match not found" };
  const title = `${f.homeTeam.name} v ${f.awayTeam.name}`;
  return { title, description: `${title}, ${f.competition.name}, ${formatDay(f.kickoffAt.toISOString())}. Events, line-ups, statistics and shot maps.`, openGraph: { title: `${title} | Footlander` }, ...(f.isReplay || f.isDemo ? { robots: { index: false } } : {}) };
}

export default async function MatchPage({ params }: Props) {
  const f = await load(params);
  if (!f) notFound();
  const viewer = await getViewer();
  const upcoming = f.status === "SCHEDULED" && !f.playerStats.length;
  const [watching, actions, h2h, standings, squads] = await Promise.all([
    emailsFor(viewer?.id, f.id),
    f.hasActions ? getFixtureActions(f.id) : [],
    headToHead(f.homeTeamId, f.awayTeamId, f.replayOfId ?? f.id),
    getStandings(f.seasonId),
    upcoming ? Promise.all([f.homeTeam, f.awayTeam].map((t) => getSquad(t.id, t.kind))) : null,
  ]);
  const shots = actions.filter((a) => a.type === "SHOT");
  const passes = actions.some((a) => a.type === "PASS");
  const teams = [f.homeTeam, f.awayTeam];
  const networks = passes
    ? teams.map((t) => {
        const starters = f.playerStats.filter((p) => p.teamId === t.id && p.started).map((p) => ({ playerId: p.playerId, name: p.player.shortName, shirt: p.shirtNumber }));
        const first = Math.min(200, ...f.playerStats.filter((p) => p.teamId === t.id && p.started && p.minuteOff !== null).map((p) => p.minuteOff!));
        return { team: t.name, network: buildPassNetwork(actions.filter((a) => a.teamId === t.id && (a.type === "PASS" || a.type === "SHOT" || a.type === "TOUCH")), starters, first) };
      })
    : [];
  const table = standings.map((g) => ({ ...g, table: g.table.filter((r) => teams.some((t) => t.id === r.teamId)) })).filter((g) => g.table.length > 0);
  const facts = [["Venue", f.venue], ["Referee", f.referee], ["Attendance", f.attendance ? formatNumber(f.attendance) : null]].filter(([, v]) => v);
  const jumps = [["lineups", upcoming ? "Squads" : "Line-ups"], ...(upcoming ? [] : [["events", "Events"], ["statistics", "Team statistics"]]), ...(f.playerStats.length ? [["players", "Player statistics"]] : []), ["history", "Head to head"]];
  return (
    <>
      <MatchLive
        key={f.id}
        initial={toLiveState(f)}
        nav={
          <nav aria-label="On this page" className="scroll-x border-b border-line">
            <ul className="wrap flex gap-1">
              {jumps.map(([id, text]) => <li key={id}><a href={`#${id}`} className="flex min-h-12 items-center whitespace-nowrap px-3 font-medium text-soft hover:text-lime">{text}</a></li>)}
            </ul>
          </nav>
        }
        actions={
          <>
            <MatchWatch fixtureId={f.id} name={`${f.homeTeam.name} v ${f.awayTeam.name}`} watching={watching !== null} emails={watching ?? false} over={["FINISHED", "CANCELLED"].includes(f.status)} signedIn={Boolean(viewer)} mailReady={mailConfigured()} />
            <Link href={`/community?fixture=${f.id}`} className={buttonVariants({ variant: "secondary" })}>Discuss</Link>
          </>
        }
      />
      <div className="wrap">
        {facts.length ? <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t border-line pt-6">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl> : null}
        <Section id="lineups" title={upcoming ? "Squads" : "Line-ups"}><Lineups f={f} squads={squads} /></Section>
        {f.status !== "SCHEDULED" && !f.isReplay ? (
          <Section title="Pitch maps">
            {shots.length ? (
              <div className="grid gap-x-10 gap-y-12 lg:grid-cols-2">
                {teams.map((t) => <ShotMap key={t.id} title={`${t.name} shots`} shots={shots.filter((s) => s.teamId === t.id)} />)}
                {networks.map((n) => <PassNetworkMap key={n.team} {...n} />)}
                {!passes ? <NoCoordinates what="passes in this match" /> : null}
              </div>
            ) : <NoCoordinates what="this match" />}
          </Section>
        ) : null}
        {f.playerStats.length ? <Section id="players" title="Player statistics"><PlayerTable f={f} /></Section> : null}
        <div className="grid gap-x-14 lg:grid-cols-2">
          <Section id="history" title="Head to head">
            {h2h.total ? (
              <>
                <p className="mb-3 text-soft">{h2h.total} {h2h.total === 1 ? "match" : "matches"} in our data: {f.homeTeam.name} won {h2h.aWins}, {f.awayTeam.name} won {h2h.bWins}, {h2h.draws} drawn.</p>
                {h2h.matches.map((m) => <FixtureRow key={m.id} f={m} showDate showCompetition />)}
              </>
            ) : <p className="text-soft">These teams have not met before in the competitions we hold.</p>}
          </Section>
          {table.length ? <Section title={`In the ${f.season.label} table`}><Standings groups={table} /></Section> : null}
        </div>
        <Sources keys={[f.sourceKey, f.eventsSource, f.statsSource, passes ? "statsbomb" : null]} />
      </div>
    </>
  );
}

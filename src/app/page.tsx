import Link from "next/link";
import { FixtureRow } from "@/components/match/fixture-row";
import { BuildUp } from "@/components/pitch/build-up";
import { Kit, surnameOf } from "@/components/players/kit";
import { PlayerCard } from "@/components/players/player-card";
import { Portrait } from "@/components/players/portrait";
import { buttonVariants } from "@/components/ui/button";
import { Section } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { formatDay, formatMinute, formatNumber, seasonText } from "@/lib/format";
import { Landing } from "@/components/landing/landing";
import { authMode } from "@/lib/env";
import { hasSession } from "@/server/auth/session";
import { getViewer } from "@/server/auth/viewer";
import { homeData } from "@/server/queries/home";
import { watched } from "@/server/queries/watchlist";

export default async function Home() {
  return authMode() === "off" || (await hasSession()) ? <Discover /> : <Landing />;
}

async function Discover() {
  const [{ live, next, latest, scorers, season, counts, feature }, viewer] = await Promise.all([homeData(), getViewer()]);
  const watching = await watched(viewer?.id, "PLAYER", scorers.map((p) => p.id));
  const matches = live.length ? live : next;
  return (
    <>
      <div className="border-b border-line">
        <div className="wrap grid items-center gap-8 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 lg:py-14">
          <div>
            <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">Beyond The Game.</h1>
            <p className="mt-5 max-w-md text-lg text-soft">
              {counts.players > 0
                ? `${formatNumber(counts.players)} players, ${formatNumber(counts.matches)} matches and ${formatNumber(counts.goals)} goals, from the first World Cup to this season. Every number names its source.`
                : "Players, matches, goals and transfers, with every number traced to its source."}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/players" className={buttonVariants()}>Find a player</Link>
              <Link href="/live" className={buttonVariants({ variant: "secondary" })}>See matches</Link>
            </div>
          </div>
          {feature ? (
            <figure className="min-w-0">
              <BuildUp steps={feature.steps} />
              <figcaption className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <span>
                  <Link href={`/goals/${feature.goal.id}`} className="link font-semibold">
                    {feature.goal.scorerName}, {formatMinute(feature.goal.minute, feature.goal.addedMinute)}
                  </Link>{" "}
                  <span className="text-soft">
                    {feature.goal.fixture.homeTeam.name} {feature.goal.fixture.homeGoals}–{feature.goal.fixture.awayGoals} {feature.goal.fixture.awayTeam.name}
                  </span>
                </span>
                <span className="text-sm text-muted">Goal of the day. {feature.goal.competition.name}, {formatDay(String(feature.goal.scoredOn))}</span>
              </figcaption>
            </figure>
          ) : scorers.length >= 3 ? (
            <ul className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3" aria-label="Leading scorers">
              {scorers.slice(0, 3).map((p, n) => (
                <li key={p.id} className={n === 0 ? "" : n === 1 ? "pt-6" : "pt-12"}>
                  <Link href={`/players/${p.slug}`} className="group relative block aspect-[3/5] overflow-hidden rounded-panel border border-line bg-pitch-ink hover:border-lime">
                    <Portrait src={p.photoUrl} name="" className="absolute inset-0 size-full object-cover object-[50%_18%]"><Kit colour={p.team?.colour} altColour={p.team?.altColour} number={p.shirtNumber} surname={surnameOf(p.name)} className="absolute inset-x-0 top-[14%] mx-auto w-[82%]" /></Portrait>
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 pb-3 pt-12">
                      <span className="block font-display text-3xl font-semibold leading-none text-lime tabular-nums">{p.stats?.goals ?? 0}<span className="sr-only"> goals</span></span>
                      <span className="mt-1 block truncate font-semibold">{surnameOf(p.name)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="wrap">
        <div className="grid gap-x-12 lg:grid-cols-2">
          <Section title={live.length ? "Playing now" : "Next matches"} aside={<Link href="/live" className="link text-soft">All matches</Link>}>
            {matches.length ? matches.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />) : <EmptyState title="No upcoming matches">The loaded competitions have no scheduled matches.</EmptyState>}
          </Section>
          <Section title="Latest results" aside={<Link href="/competitions" className="link text-soft">All competitions</Link>}>
            {latest.length ? latest.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />) : <EmptyState title="No results yet">Load a data source to see results here. The README explains how.</EmptyState>}
          </Section>
        </div>
        {scorers.length ? (
          <Section title={season ? `Leading scorers, ${seasonText(season)}` : "Leading scorers"} aside={<Link href={`/players${season ? `?season=${season}` : ""}`} className="link text-soft">All players</Link>}>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {scorers.map((p) => (
                <PlayerCard key={p.id} player={p} watching={watching.has(p.id)} signedIn={Boolean(viewer)} period={season ? seasonText(season) : "all seasons"} />
              ))}
            </div>
          </Section>
        ) : null}
      </div>
    </>
  );
}

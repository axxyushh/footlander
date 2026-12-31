import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuildUp } from "@/components/pitch/build-up";
import { NoCoordinates, ShotMap } from "@/components/pitch/maps";
import { Sources } from "@/components/provenance";
import { Crest, Flag } from "@/components/ui/badges";
import { buttonVariants } from "@/components/ui/button";
import { formatDay, formatMinute } from "@/lib/format";
import { getGoal, goalBuildUp } from "@/server/queries/goals";

type Props = { params: Promise<{ id: string }> };
const load = async (params: Props["params"]) => {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 && id < 2 ** 31 ? getGoal(id) : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await load(params);
  if (!g) return { title: "Goal not found" };
  const title = `${g.scorerName}, ${g.fixture.homeTeam.name} v ${g.fixture.awayTeam.name}`;
  return { title, description: `${g.scorerName}'s ${formatMinute(g.minute, g.addedMinute)} goal, ${g.competition.name} ${g.season.label}.`, openGraph: { title } };
}

export default async function GoalPage({ params }: Props) {
  const g = await load(params);
  if (!g) notFound();
  const steps = await goalBuildUp(g.fixtureId, g.teamId, g.minute, g.scorerId);
  const passes = steps.filter((s) => s.type === "PASS").length;
  const facts = [
    ["Scored for", <Link key="t" href={`/teams/${g.team.slug}`} className="inline-flex items-center gap-2 hover:text-lime"><Crest team={g.team} size={20} />{g.team.name}</Link>],
    ["Assist", g.assister ? <Link key="a" href={`/players/${g.assister.slug}`} className="link">{g.assister.fullName}</Link> : null],
    ["Type", g.type === "Not recorded" ? null : g.type], ["Body part", g.bodyPart], ["Chance quality", g.xg !== null ? `${g.xg.toFixed(2)} xG` : null],
    ["Score after", g.homeScore !== null ? `${g.homeScore}–${g.awayScore}` : null], ["Final score", `${g.fixture.homeGoals}–${g.fixture.awayGoals}${g.fixture.homePens !== null ? ` (${g.fixture.homePens}–${g.fixture.awayPens} on penalties)` : ""}`],
    ["Competition", <Link key="c" href={`/competitions/${g.competition.slug}?season=${encodeURIComponent(g.season.label)}`} className="link">{g.competition.name} {g.season.label}</Link>],
    ["Stage", g.fixture.stage ?? (g.fixture.matchday ? `Matchday ${g.fixture.matchday}` : null)], ["Venue", g.fixture.venue], ["Date", formatDay(g.scoredOn.toISOString())],
  ].filter(([, v]) => v) as [string, ReactNode][];
  return (
    <div className="wrap py-10">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        {g.scorer ? <Link href={`/players/${g.scorer.slug}`} className="hover:text-lime">{g.scorerName}</Link> : g.scorerName}, {formatMinute(g.minute, g.addedMinute) || "minute unknown"}
      </h1>
      <p className="mt-2 flex items-center gap-2 text-lg text-soft"><Flag code={g.scorer?.nationalityCode} />{g.fixture.homeTeam.name} {g.fixture.homeGoals}–{g.fixture.awayGoals} {g.fixture.awayTeam.name}</p>
      <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          {steps.length ? (
            <figure>
              <BuildUp steps={steps} />
              <figcaption className="mt-3 text-soft">{passes ? `${passes} ${passes === 1 ? "pass" : "passes"} led to the shot.` : "Straight from the shot, with no passes before it."} Green lines are passes, dashed lines are runs with the ball, lime is the shot.</figcaption>
            </figure>
          ) : g.x !== null && g.y !== null ? (
            <ShotMap title="Where it was scored from" shots={[{ type: "SHOT", minute: g.minute ?? 0, x: g.x, y: g.y, endX: null, endY: null, success: true, outcome: "Goal", detail: g.type, xg: g.xg, playerId: g.scorerId, recipientId: null, teamId: g.teamId }]} />
          ) : <NoCoordinates what="this goal" />}
          <div className="mt-6">
            {g.videoUrl && g.videoLicence ? (
              <a href={g.videoUrl} rel="noopener" className={buttonVariants({ variant: "secondary" })}>Watch the goal ({g.videoLicence})</a>
            ) : <p className="text-sm text-muted">No video: we only link to footage whose owner has licensed it, and none is on file for this goal.</p>}
          </div>
        </div>
        <div>
          <dl className="divide-y divide-line border-y border-line">
            {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-2.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
          </dl>
          <Link href={`/matches/${g.fixtureId}`} className={buttonVariants({ className: "mt-6" })}>Open the match</Link>
        </div>
      </div>
      <Sources keys={[g.sourceKey, steps.length ? "statsbomb" : null]} />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { DayNav } from "@/components/match/day-nav";
import { FixtureRow } from "@/components/match/fixture-row";
import { LiveList } from "@/components/match/live-list";
import { Flag } from "@/components/ui/badges";
import { PageHeader, Section } from "@/components/ui/page";
import { EmptyState, Notice } from "@/components/ui/states";
import { env } from "@/lib/env";
import { formatDay } from "@/lib/format";
import { plainParams, type SearchParams } from "@/lib/utils";
import { db } from "@/server/db";
import { dayRange, listFixtures, listLive } from "@/server/queries/fixtures";

export const metadata: Metadata = { title: "Live matches", description: "Live scores, and every fixture and result by day in your own time zone." };

const today = (offset: number) => new Date(Date.now() + offset * 60_000).toISOString().slice(0, 10);

export default async function LivePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const offset = Math.max(-840, Math.min(840, Math.round(Number(raw.tz)) || 0));
  const explicit = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? "") && !Number.isNaN(Date.parse(raw.date!));
  const day = explicit ? raw.date! : today(offset);
  const range = dayRange(day, offset);
  const [live, fixtures] = await Promise.all([listLive(), listFixtures({ kickoffAt: range, isReplay: false }, { take: 200 })]);
  const groups = [...Map.groupBy(fixtures, (f) => f.competition.id).values()].sort((a, b) => a[0]!.competition.tier - b[0]!.competition.tier || a[0]!.competition.name.localeCompare(b[0]!.competition.name));
  const nearest = fixtures.length ? null : await db.fixture.findFirst({ where: { isReplay: false, status: "SCHEDULED", kickoffAt: { gte: range.lt } }, orderBy: { kickoffAt: "asc" }, select: { kickoffAt: true } });
  const feed = Boolean(env().API_FOOTBALL_KEY || env().FOOTBALL_DATA_KEY);
  const next = nearest ? new Date(nearest.kickoffAt.getTime() + offset * 60_000).toISOString().slice(0, 10) : null;
  return (
    <div className="wrap">
      <PageHeader title="Live">Scores as they happen, and every match by day.</PageHeader>
      {!feed ? <Notice title="No live score provider is connected">Fixtures and past results are real, but scores will not update during play until a football-data.org or API-Football key is added. Matches tagged Replay are finished games played back to show how live coverage works.</Notice> : null}
      <Section title="Playing now"><LiveList initial={live} /></Section>
      <Section title={formatDay(day)} aside={<DayNav day={day} offset={offset} explicit={explicit} />}>
        {groups.length ? (
          <div className="grid gap-8">
            {groups.map((g) => (
              <div key={g[0]!.competition.id}>
                <h3 className="flex items-center gap-2.5 border-b border-line-strong pb-2 text-lg font-semibold"><Flag code={g[0]!.competition.countryCode} /><Link href={`/competitions/${g[0]!.competition.slug}`} className="hover:text-lime">{g[0]!.competition.name}</Link></h3>
                <div className="grid gap-x-10 lg:grid-cols-2">{g.map((f) => <FixtureRow key={f.id} f={f} />)}</div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No matches on this day" action={next ? <Link href={`/live?date=${next}&tz=${offset}`} className="link font-semibold">Go to the next matches, {formatDay(next)}</Link> : null}>None of the competitions we hold plays today.</EmptyState>
        )}
      </Section>
    </div>
  );
}

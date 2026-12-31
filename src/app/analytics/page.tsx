import type { Metadata } from "next";
import Link from "next/link";
import { ScatterPlot } from "@/components/charts/scatter";
import { LinkSelect } from "@/components/ui/link-select";
import { PageHeader, Section } from "@/components/ui/page";
import { EmptyState, Notice } from "@/components/ui/states";
import { Sources } from "@/components/provenance";
import { POSITION_LABEL } from "@/lib/format";
import { formatMetric, METRIC, METRICS, sumRows, type PositionGroupKey, type StatRow } from "@/lib/metrics";
import { plainParams, type SearchParams } from "@/lib/utils";
import { cached } from "@/server/cache";
import { db } from "@/server/db";
import { comparableLine } from "@/server/queries/players";

export const metadata: Metadata = { title: "Analytics", description: "Plot any two measures for every player in a competition, rank them per 90 minutes, and find matches with full pitch data." };

const lowerFirst = (s: string) => s[0]!.toLowerCase() + s.slice(1);

const PRESETS = [
  { x: "xg", y: "goals", text: "Finishing: goals against expected goals" },
  { x: "keyPasses", y: "assists", text: "Creating: assists against key passes" },
  { x: "shots", y: "shotAccuracy", text: "Shooting: accuracy against volume" },
  { x: "tackles", y: "interceptions", text: "Defending: interceptions against tackles" },
];

export default async function AnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const seasons = await cached("analytics-seasons", 900, () =>
    db.season.findMany({ where: { playerStats: { some: { minutes: { gt: 0 } } } }, include: { competition: { select: { slug: true, name: true, tier: true, isDemo: true } } }, orderBy: [{ startYear: "desc" }, { competition: { tier: "asc" } }, { competition: { name: "asc" } }] }),
  );
  const competitions = [...new Map(seasons.map((s) => [s.competition.slug, s.competition])).values()].sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  const competition = competitions.find((c) => c.slug === raw.competition) ?? competitions.find((c) => c.slug === "premier-league") ?? competitions[0];
  const options = seasons.filter((s) => s.competition.slug === competition?.slug);
  const now = new Date();
  // Default to the newest complete season: a dozen matches into a new one, rates are still noise.
  const season = options.find((s) => s.label === raw.season) ?? options.find((s) => !s.endDate || new Date(s.endDate) < now) ?? options[0];
  if (!competition || !season) return <div className="wrap"><PageHeader title="Analytics" /><EmptyState title="Nothing to analyse yet">Load a data source with player minutes first.</EmptyState></div>;
  const position = (["DEFENDER", "MIDFIELDER", "FORWARD", "GOALKEEPER"].includes(raw.position ?? "") ? raw.position : "FORWARD") as PositionGroupKey;
  const pool = await cached(`analytics:${season.id}:${position}`, 900, async () => {
    const rows = await db.playerSeasonStats.findMany({ where: { seasonId: season.id, minutes: { gt: 0 }, player: { positionGroup: position } }, include: { player: { select: { id: true, slug: true, fullName: true, shortName: true } }, team: { select: { name: true } } } });
    const groups = Map.groupBy(rows, (r) => r.playerId);
    return [...groups.values()].map((list) => {
      const { line } = sumRows(list as StatRow[]);
      return { ...list[0]!.player, team: list.map((l) => l.team.name).join(", "), minutes: line.minutes ?? 0, line: comparableLine(line, position), source: list[0]!.sourceKey };
    });
  });
  const minimum = Math.round(Math.max(0, ...pool.map((p) => p.minutes)) / 4);
  const players = pool.filter((p) => p.minutes >= minimum);
  const measures = METRICS.filter((m) => players.filter((p) => p.line[m.key] !== undefined).length > players.length / 2);
  const valid = (k: string | undefined, fallback: string[]) => (measures.some((m) => m.key === k) ? k! : (fallback.find((f) => measures.some((m) => m.key === f)) ?? measures[0]?.key ?? "goals"));
  const x = valid(raw.x, position === "GOALKEEPER" ? ["saves"] : ["xg", "shots"]);
  const y = valid(raw.y, position === "GOALKEEPER" ? ["savePercentage"] : ["goals"]);
  const label = (k: string) => `${METRIC[k]!.label}${METRIC[k]!.kind === "count" ? " per 90" : ""}`;
  const points = players.flatMap((p) => (p.line[x] !== undefined && p.line[y] !== undefined ? [{ slug: p.slug, name: p.shortName, team: p.team, x: p.line[x]!, y: p.line[y]! }] : []));
  const ranked = [...players].filter((p) => p.line[y] !== undefined).sort((a, b) => (METRIC[y]!.lowerIsBetter ? 1 : -1) * (a.line[y]! - b.line[y]!)).slice(0, 15);
  const params = { ...raw, competition: competition.slug, season: season.label, position, x, y };
  const located = await cached("located-matches", 900, async () => {
    const groups = await db.fixture.groupBy({ by: ["seasonId"], where: { isReplay: false, actions: { some: { type: "PASS" } } }, _count: true });
    const names = await db.season.findMany({ where: { id: { in: groups.map((g) => g.seasonId) } }, include: { competition: true } });
    return groups.map((g) => { const s = names.find((n) => n.id === g.seasonId)!; return { slug: s.competition.slug, name: s.competition.name, label: s.label, count: g._count }; }).sort((a, b) => b.count - a.count);
  });
  const measureOptions = measures.map((m) => ({ value: m.key, label: m.label }));
  return (
    <div className="wrap">
      <PageHeader title="Analytics">Every player in a role, on two measures at once. All counts are per 90 minutes, so a substitute and a regular start level.</PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <LinkSelect label="Competition" name="competition" path="/analytics" params={params} reset={["season", "x", "y"]} options={competitions.map((c) => ({ value: c.slug, label: c.name }))} />
        <LinkSelect label="Season" name="season" path="/analytics" params={params} options={options.map((s) => ({ value: s.label, label: s.label }))} />
        <LinkSelect label="Position" name="position" path="/analytics" params={params} reset={["x", "y"]} options={Object.entries(POSITION_LABEL).map(([value, l]) => ({ value, label: `${l}s` }))} />
        <LinkSelect label="Across" name="x" path="/analytics" params={params} options={measureOptions} />
        <LinkSelect label="Up" name="y" path="/analytics" params={params} options={measureOptions} className="max-lg:col-span-2" />
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
        {PRESETS.filter((p) => measures.some((m) => m.key === p.x) && measures.some((m) => m.key === p.y)).map((p) => <li key={p.text}><Link scroll={false} href={`/analytics?${new URLSearchParams({ competition: competition.slug, season: season.label, position, x: p.x, y: p.y })}`} className="link inline-flex min-h-9 items-center text-[0.9375rem] text-soft pointer-coarse:min-h-11">{p.text}</Link></li>)}
      </ul>
      {season.endDate && new Date(season.endDate) > now ? <div className="mt-5"><Notice title="This season is still being played" tone="line">Rates from a few matches move quickly. A finished season gives a steadier picture.</Notice></div> : null}
      <Section title={`${label(y)} against ${lowerFirst(METRIC[x]!.label)}`} aside={<p className="text-sm text-muted">{points.length} {POSITION_LABEL[position]!.toLowerCase()}s with {minimum.toLocaleString("en-GB")}+ minutes</p>}>
        {points.length >= 5 && x !== y ? <ScatterPlot points={points} xLabel={label(x)} yLabel={label(y)} diagonal={x === "xg" && y === "goals"} /> : <EmptyState title={x === y ? "Choose two different measures" : "Too few players"}>{x === y ? null : "This competition did not record both measures for enough players."}</EmptyState>}
      </Section>
      <Section title={`Ranked by ${lowerFirst(label(y))}`}>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Ranking">
          <table className="data-table min-w-[34rem]">
            <thead><tr><th className="w-10"><span className="sr-only">Rank</span></th><th className="text-start">Player</th><th className="text-start">Team</th><th>Minutes</th><th>{label(x)}</th><th>{label(y)}</th></tr></thead>
            <tbody>{ranked.map((p, i) => <tr key={p.id}><td className="text-muted">{i + 1}</td><td className="text-start"><Link className="link font-medium" href={`/players/${p.slug}?season=${season.startYear}&competition=${competition.slug}`}>{p.fullName}</Link></td><td className="text-start text-muted">{p.team}</td><td>{p.minutes.toLocaleString("en-GB")}</td><td>{formatMetric(x, p.line[x], true)}</td><td className="font-semibold">{formatMetric(y, p.line[y], true)}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>
      <Section title="Matches with full pitch data">
        {located.length ? (
          <>
            <p className="mb-3 max-w-prose text-soft">Heatmaps, passing maps and passing networks need the location of every touch. These competitions have it, so open any match or player from them.</p>
            <ul className="grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-3">{located.map((l) => <li key={l.slug + l.label} className="border-b border-line"><Link className="flex min-h-14 items-center justify-between gap-4 hover:text-lime" href={`/competitions/${l.slug}?season=${encodeURIComponent(l.label)}&tab=results`}><span className="font-medium">{l.name} {l.label}</span><span className="text-sm text-muted">{l.count} matches</span></Link></li>)}</ul>
          </>
        ) : <p className="max-w-prose text-soft">No loaded match has pass and touch locations, so heatmaps and passing networks are not shown anywhere. The README explains how to load StatsBomb Open Data for local research.</p>}
      </Section>
      <Sources keys={pool.map((p) => p.source)} />
    </div>
  );
}

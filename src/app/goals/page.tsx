import type { Metadata } from "next";
import Link from "next/link";
import { Crest, Flag } from "@/components/ui/badges";
import { LinkSelect, SearchForm } from "@/components/ui/link-select";
import { PageHeader, Pagination } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { formatDay, formatMinute, formatNumber, seasonText } from "@/lib/format";
import { plainParams, type SearchParams } from "@/lib/utils";
import { db } from "@/server/db";
import { GOAL_TYPES, goalFilters, searchGoals } from "@/server/queries/goals";
import { playerFacets } from "@/server/queries/players";

export const metadata: Metadata = { title: "Goal archive", description: "Search goals by scorer, team, competition, season, nationality and type, from 1930 to this season." };

export default async function GoalsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const filters = goalFilters.parse(raw);
  const [{ goals, total, capped }, facets, player, team] = await Promise.all([
    searchGoals(filters),
    playerFacets(),
    filters.player ? db.player.findUnique({ where: { id: filters.player }, select: { fullName: true } }) : null,
    filters.team ? db.team.findUnique({ where: { slug: filters.team }, select: { name: true } }) : null,
  ]);
  const subject = [player ? `by ${player.fullName}` : null, team ? `for ${team.name}` : null].filter(Boolean).join(" ");
  const filtered = Object.keys(raw).some((k) => k !== "page" && raw[k]);
  return (
    <div className="wrap">
      <PageHeader title="Goal archive">Who scored, who set it up, when and how. Older goals have a scorer and minute; recent ones also have a position on the pitch and the quality of the chance.</PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 [&>form]:max-sm:col-span-2">
        <SearchForm path="/goals" params={raw} label="Scorer" placeholder="For example Marta" />
        <LinkSelect label="Competition" name="competition" path="/goals" params={raw} any="Any competition" options={facets.competitions.map((c) => ({ value: c.slug, label: c.name }))} />
        <LinkSelect label="Season" name="season" path="/goals" params={raw} any="Any season" options={facets.seasons.map((y) => ({ value: String(y), label: seasonText(y) }))} />
        <LinkSelect label="Scorer's country" name="country" path="/goals" params={raw} any="Any country" options={facets.nationalities.map((n) => ({ value: n.code, label: n.name }))} />
        <LinkSelect label="Type" name="type" path="/goals" params={raw} any="Any type" options={GOAL_TYPES.map((t) => ({ value: t, label: t }))} />
        <LinkSelect label="Football" name="gender" path="/goals" params={raw} any="Men's and women's" options={[{ value: "MEN", label: "Men's" }, { value: "WOMEN", label: "Women's" }]} />
      </div>
      <p className="mb-2 mt-6 flex flex-wrap items-center gap-4 text-soft" role="status">
        {capped ? `More than ${formatNumber(50_000)}` : formatNumber(total)} {total === 1 ? "goal" : "goals"} {subject}
        {filtered ? <Link href="/goals" className="link">Clear filters</Link> : null}
      </p>
      {goals.length ? (
        <ul className="border-t border-line">
          {goals.map((g) => (
            <li key={g.id} className="relative grid grid-cols-[3.500rem_minmax(0,1fr)] items-center gap-x-4 border-b border-line py-3 hover:bg-surface sm:grid-cols-[4.500rem_minmax(0,1.300fr)_minmax(0,1.500fr)_9rem]">
              <span className="row-span-3 font-display text-2xl font-semibold tabular-nums sm:row-span-1">{formatMinute(g.minute, g.addedMinute) || "–"}</span>
              <span className="min-w-0">
                <Link href={`/goals/${g.id}`} className="flex items-center gap-2 font-semibold after:absolute after:inset-0"><Flag code={g.scorer?.nationalityCode} /><span className="truncate">{g.scorerName}</span></Link>
                <span className="block truncate text-sm text-muted">{g.isOwnGoal ? "Own goal" : [g.type === "Not recorded" ? null : g.type, g.assister ? `assist ${g.assister.fullName}` : null].filter(Boolean).join(", ") || "How it was scored is not recorded"}</span>
              </span>
              <span className="flex min-w-0 items-center gap-2"><Crest team={g.team} size={18} /><span className="truncate">{g.fixture.homeTeam.shortName} {g.fixture.homeGoals}–{g.fixture.awayGoals} {g.fixture.awayTeam.shortName}</span></span>
              <span className="text-sm text-muted sm:text-right">{formatDay(g.scoredOn.toISOString())}<span className="block truncate max-sm:inline max-sm:before:content-[',_']">{g.competition.name}</span></span>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No goals match">Try a different spelling, or remove a filter. Scorers are listed by the name they are best known by.</EmptyState>}
      <Pagination path="/goals" params={raw} page={filters.page} pageCount={Math.min(400, Math.ceil(total / filters.pageSize))} />
    </div>
  );
}

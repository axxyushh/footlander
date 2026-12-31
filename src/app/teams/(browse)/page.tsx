import type { Metadata } from "next";
import Link from "next/link";
import { Crest, Flag } from "@/components/ui/badges";
import { LinkSelect, SearchForm } from "@/components/ui/link-select";
import { PageHeader, Pagination } from "@/components/ui/page";
import { DemoTag, EmptyState } from "@/components/ui/states";
import { plural } from "@/lib/format";
import { plainParams, type SearchParams } from "@/lib/utils";
import { listCompetitions } from "@/server/queries/competitions";
import { searchTeams, teamFilters } from "@/server/queries/teams";

export const metadata: Metadata = { title: "Teams", description: "Clubs and national teams in men's and women's football, with squads, form, fixtures and results." };

export default async function TeamsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const filters = teamFilters.parse(raw);
  const [teams, competitions] = await Promise.all([searchTeams(filters), listCompetitions()]);
  const total = teams[0]?.total ?? 0;
  return (
    <div className="wrap">
      <PageHeader title="Teams">Clubs and national teams, most matches in our data first.</PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>form]:max-sm:col-span-2">
        <SearchForm path="/teams" params={raw} label="Name" placeholder="For example Arsenal" />
        <LinkSelect label="Type" name="kind" path="/teams" params={raw} any="Clubs and countries" options={[{ value: "CLUB", label: "Clubs" }, { value: "NATIONAL", label: "National teams" }]} />
        <LinkSelect label="Football" name="gender" path="/teams" params={raw} any="Men's and women's" options={[{ value: "MEN", label: "Men's" }, { value: "WOMEN", label: "Women's" }]} />
        <LinkSelect label="Playing in" name="competition" path="/teams" params={raw} any="Any competition" options={competitions.map((c) => ({ value: c.slug, label: c.name }))} />
      </div>
      <p className="mt-5 text-soft" role="status">{plural(total, "team")}</p>
      {teams.length ? (
        <ul className="mt-3 grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {teams.map((t) => (
            <li key={t.id} className="border-b border-line">
              <Link href={`/teams/${t.slug}`} className="flex min-h-[4.500rem] items-center gap-4 py-3 hover:text-lime">
                <Crest team={t} size={34} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2"><span className="truncate font-display text-lg font-semibold">{t.name}</span><DemoTag show={t.isDemo} /></span>
                  <span className="flex items-center gap-2 text-sm text-muted">{t.kind === "CLUB" ? <Flag code={t.countryCode} className="h-3 w-4" /> : null}{t.kind === "CLUB" ? t.country : "National team"}, {plural(t.matches, "match", "matches")}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No teams match" className="mt-6">Check the spelling, or remove a filter.</EmptyState>}
      <Pagination path="/teams" params={raw} page={filters.page} pageCount={Math.ceil(total / filters.pageSize)} />
    </div>
  );
}

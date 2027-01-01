import type { Metadata } from "next";
import { PlayerCard } from "@/components/players/player-card";
import { PlayerFilterBar } from "@/components/players/player-filters";
import { PageHeader, Pagination } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { seasonText } from "@/lib/format";
import { first, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { playerFacets, playerFilters, searchPlayers } from "@/server/queries/players";
import { watched } from "@/server/queries/watchlist";

export const metadata: Metadata = { title: "Players", description: "Search and filter footballers by position, club, competition, nationality, age and season.", openGraph: { title: "Players | Footlander" } };

export default async function PlayersPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = Object.fromEntries(Object.entries(await searchParams).flatMap(([k, v]) => (first(v) ? [[k, first(v)!]] : []))) as Record<string, string>;
  const filters = playerFilters.parse(raw);
  const [{ players, total }, facets, viewer, team] = await Promise.all([
    searchPlayers(filters),
    playerFacets(),
    getViewer(),
    filters.team ? db.team.findUnique({ where: { slug: filters.team }, select: { name: true } }) : null,
  ]);
  const watching = await watched(viewer?.id, "PLAYER", players.map((p) => p.id));
  const period = filters.season ? seasonText(filters.season) : filters.competition ? "this competition" : "all seasons";
  return (
    <div className="wrap">
      <PageHeader title="Players">{period !== "all seasons" ? `Card totals cover ${period}.` : "Cards show whole careers where a full record exists, and say so when they do not. Choose a season to see just that year."}</PageHeader>
      <PlayerFilterBar facets={facets} params={raw} total={total} teamName={team?.name ?? null} />
      {players.length ? (
        <ul className="mt-6 grid gap-5 min-[480px]:grid-cols-2 md:grid-cols-3 2xl:grid-cols-4">
          {players.map((p) => (
            <li key={p.id} className="min-w-0 [contain-intrinsic-size:auto_24rem] [content-visibility:auto]">
              <PlayerCard player={p} watching={watching.has(p.id)} signedIn={Boolean(viewer)} period={period} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No players match" className="mt-6">Check the spelling, or remove a filter. Some seasons cover only certain competitions.</EmptyState>
      )}
      <Pagination path="/players" params={raw} page={filters.page} pageCount={Math.ceil(total / filters.pageSize)} />
    </div>
  );
}

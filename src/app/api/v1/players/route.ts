import { pageMeta, route } from "@/server/api/route";
import { playerFilters, searchPlayers } from "@/server/queries/players";

export const GET = route({ query: playerFilters, cdnSeconds: 60 }, async ({ query }) => {
  const { players, total } = await searchPlayers(query);
  return { data: players, meta: pageMeta(query.page, query.pageSize, total) };
});

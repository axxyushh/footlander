import { pageMeta, route } from "@/server/api/route";
import { searchTeams, teamFilters } from "@/server/queries/teams";

export const GET = route({ query: teamFilters, cdnSeconds: 300 }, async ({ query }) => {
  const rows = await searchTeams(query);
  return { data: rows.map(({ total: _total, ...t }) => t), meta: pageMeta(query.page, query.pageSize, rows[0]?.total ?? 0) };
});

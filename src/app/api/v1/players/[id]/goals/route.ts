import { idParam, pageMeta, pageQuery, route } from "@/server/api/route";
import { goalFilters, searchGoals } from "@/server/queries/goals";

export const GET = route({ params: idParam, query: pageQuery, cdnSeconds: 300 }, async ({ params, query }) => {
  const { goals, total } = await searchGoals(goalFilters.parse({ player: params.id, ...query }));
  return { data: goals, meta: pageMeta(query.page, query.pageSize, total) };
});

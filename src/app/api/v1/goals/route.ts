import { pageMeta, route } from "@/server/api/route";
import { goalFilters, searchGoals } from "@/server/queries/goals";

export const GET = route({ query: goalFilters, cdnSeconds: 120 }, async ({ query }) => {
  const { goals, total, capped } = await searchGoals(query);
  return { data: goals, meta: { ...pageMeta(query.page, query.pageSize, total), totalIsMinimum: capped } };
});

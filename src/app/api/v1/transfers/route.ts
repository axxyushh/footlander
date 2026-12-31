import { pageMeta, route } from "@/server/api/route";
import { searchTransfers, transferFilters } from "@/server/queries/transfers";

export const GET = route({ query: transferFilters, cdnSeconds: 120 }, async ({ query }) => {
  const { transfers, total } = await searchTransfers(query);
  return { data: transfers, meta: pageMeta(query.page, query.pageSize, total) };
});

import { z } from "zod";
import { idParam, route } from "@/server/api/route";
import { getMatchLog } from "@/server/queries/players";
import { toFixtureSummary } from "@/server/queries/summary";

const query = z.object({ season: z.coerce.number().int().optional(), competition: z.string().max(80).optional(), team: z.string().max(120).optional(), take: z.coerce.number().int().min(1).max(100).default(20) });

export const GET = route({ params: idParam, query, cdnSeconds: 120 }, async ({ params, query }) => {
  const { rows, total } = await getMatchLog(params.id, query, query.take);
  return {
    data: rows.map((r) => ({ fixture: toFixtureSummary(r.fixture), started: r.started, minutes: r.minutes, goals: r.goals, assists: r.assists, yellowCards: r.yellowCards, redCards: r.redCards, metrics: r.metrics })),
    meta: { total },
  };
});

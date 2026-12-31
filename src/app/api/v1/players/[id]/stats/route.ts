import { z } from "zod";
import { sumRows } from "@/lib/metrics";
import { idParam, route } from "@/server/api/route";
import { getSeasonRows, inScope } from "@/server/queries/players";

const query = z.object({ season: z.coerce.number().int().optional(), competition: z.string().max(80).optional(), team: z.string().max(120).optional() });

export const GET = route({ params: idParam, query, cdnSeconds: 300 }, async ({ params, query }) => {
  const rows = (await getSeasonRows(params.id)).filter((r) => inScope(r, query));
  const { line, partial } = sumRows(rows);
  return {
    data: {
      totals: line,
      partialMetrics: partial,
      rows: rows.map((r) => ({
        season: r.season.label, startYear: r.startYear, competition: { slug: r.season.competition.slug, name: r.season.competition.name }, team: { slug: r.team.slug, name: r.team.name },
        appearances: r.appearances, starts: r.starts, minutes: r.minutes, goals: r.goals, assists: r.assists, yellowCards: r.yellowCards, redCards: r.redCards, metrics: r.metrics, source: r.sourceKey,
      })),
    },
  };
});

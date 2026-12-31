import { z } from "zod";
import { notFound } from "@/server/api/errors";
import { route } from "@/server/api/route";
import { getCompetition } from "@/server/queries/competitions";
import { getStandings } from "@/server/queries/fixtures";

export const GET = route({ params: z.object({ slug: z.string().max(80) }), query: z.object({ season: z.string().max(12).optional() }), cdnSeconds: 60 }, async ({ params, query }) => {
  const c = await getCompetition(params.slug);
  const season = c && (query.season ? c.seasons.find((s) => s.label === query.season) : (c.seasons.find((s) => s.isCurrent) ?? c.seasons[0]));
  if (!c || !season) throw notFound("Competition season");
  return { data: await getStandings(season.id), meta: { competition: c.name, season: season.label } };
});

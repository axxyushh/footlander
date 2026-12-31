import { z } from "zod";
import { badRequest } from "@/server/api/errors";
import { route } from "@/server/api/route";
import { comparePlayers } from "@/server/queries/compare";

const body = z.object({
  playerIds: z.array(z.number().int().positive()).min(2, "Choose at least two players.").max(4, "Compare up to four players.").refine((ids) => new Set(ids).size === ids.length, "Choose different players."),
  season: z.number().int().optional(),
  competition: z.string().max(80).optional(),
});

export const POST = route({ body }, async ({ body }) => {
  const result = await comparePlayers(body.playerIds, { season: body.season, competition: body.competition });
  if (result.entries.length < 2) throw badRequest("One of those players does not exist.");
  return { data: result };
});

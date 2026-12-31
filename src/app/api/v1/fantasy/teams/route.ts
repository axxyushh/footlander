import { z } from "zod";
import { route } from "@/server/api/route";
import { cleanText } from "@/server/community/text";
import { createTeam, updateTeam } from "@/server/fantasy/service";

const lineup = z.object({
  picks: z.array(z.object({ playerId: z.number().int().positive(), isStarter: z.boolean(), benchOrder: z.number().int().min(1).max(4).nullable() })).length(15, "Pick 15 players."),
  captainId: z.number().int().positive(),
  viceId: z.number().int().positive(),
});
const name = z.string().transform(cleanText).pipe(z.string().min(2, "Name your team.").max(30));

export const POST = route({ auth: "user", body: lineup.extend({ gameId: z.number().int().positive(), name }) }, async ({ viewer, body }) => ({ data: { id: (await createTeam(viewer.id, body.gameId, body.name, body)).id }, status: 201 }));
export const PUT = route({ auth: "user", body: lineup.extend({ teamId: z.string().max(40) }) }, async ({ viewer, body }) => ({ data: await updateTeam(viewer.id, body.teamId, body) }));

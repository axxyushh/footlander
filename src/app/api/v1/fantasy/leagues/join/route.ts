import { z } from "zod";
import { route } from "@/server/api/route";
import { joinLeague } from "@/server/fantasy/service";

const body = z.object({ code: z.string().trim().min(4).max(20).optional(), leagueId: z.string().max(40).optional() }).refine((v) => v.code || v.leagueId, "Enter a league code.");
export const POST = route({ auth: "user", body, limit: { max: 20, windowSeconds: 600 } }, async ({ viewer, body }) => ({ data: await joinLeague(viewer.id, body) }));

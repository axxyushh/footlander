import { z } from "zod";
import { route } from "@/server/api/route";
import { cleanText } from "@/server/community/text";
import { createLeague } from "@/server/fantasy/service";

const body = z.object({ gameId: z.number().int().positive(), name: z.string().transform(cleanText).pipe(z.string().min(3, "Name your league.").max(40)), isPublic: z.boolean() });
export const POST = route({ auth: "user", body }, async ({ viewer, body }) => {
  const l = await createLeague(viewer.id, body.gameId, body.name, body.isPublic);
  return { data: { id: l.id, joinCode: l.joinCode }, status: 201 };
});

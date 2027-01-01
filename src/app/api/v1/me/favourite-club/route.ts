import { z } from "zod";
import { route } from "@/server/api/route";
import { setFavouriteClub } from "@/server/community/service";

export const PUT = route({ auth: "user", body: z.object({ clubId: z.number().int().positive().nullable() }) }, async ({ viewer, body }) => {
  await setFavouriteClub(viewer, body.clubId);
  return { data: { clubId: body.clubId } };
});

import { z } from "zod";
import { cuidParam, route } from "@/server/api/route";
import { vote } from "@/server/community/service";

export const PUT = route({ auth: "user", params: cuidParam, body: z.object({ optionId: z.string().max(40) }) }, async ({ viewer, params, body }) => {
  await vote(viewer, params.id, body.optionId);
  return { data: { optionId: body.optionId } };
});

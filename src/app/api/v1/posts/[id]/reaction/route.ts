import { z } from "zod";
import { cuidParam, route } from "@/server/api/route";
import { react } from "@/server/community/service";

export const PUT = route({ auth: "user", params: cuidParam, body: z.object({ kind: z.enum(["LIKE", "FIRE", "LAUGH", "SHOCK"]).nullable() }) }, async ({ viewer, params, body }) => {
  await react(viewer, params.id, body.kind);
  return { data: { kind: body.kind } };
});

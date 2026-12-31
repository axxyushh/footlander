import { z } from "zod";
import { route } from "@/server/api/route";
import { setBlock } from "@/server/community/service";

export const PUT = route({ auth: "user", body: z.object({ userId: z.string().max(40), blocked: z.boolean() }) }, async ({ viewer, body }) => {
  await setBlock(viewer, body.userId, body.blocked);
  return { data: { blocked: body.blocked } };
});

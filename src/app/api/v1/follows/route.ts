import { z } from "zod";
import { route } from "@/server/api/route";
import { setFollow } from "@/server/community/service";

const body = z.object({ targetType: z.enum(["USER", "TEAM", "PLAYER"]), targetId: z.string().min(1).max(40), following: z.boolean() });
export const PUT = route({ auth: "user", body }, async ({ viewer, body }) => {
  await setFollow(viewer, body.targetType, body.targetId, body.following);
  return { data: { following: body.following } };
});

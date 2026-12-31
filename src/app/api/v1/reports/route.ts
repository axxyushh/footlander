import { z } from "zod";
import { route } from "@/server/api/route";
import { report } from "@/server/community/service";

const body = z
  .object({ postId: z.string().max(40).optional(), commentId: z.string().max(40).optional(), reason: z.enum(["Spam", "Abuse or harassment", "Hate", "Misinformation", "Something else"]) })
  .refine((v) => Boolean(v.postId) !== Boolean(v.commentId), "Report one post or one comment.");
export const POST = route({ auth: "user", body, limit: { max: 20, windowSeconds: 3600 } }, async ({ viewer, body: { reason, ...target } }) => {
  await report(viewer, target, reason);
  return { data: { reported: true }, status: 201 };
});

import { cuidParam, route } from "@/server/api/route";
import { moderate, moderationInput } from "@/server/community/service";

export const POST = route({ auth: "MODERATOR", params: cuidParam, body: moderationInput }, async ({ viewer, params, body }) => {
  await moderate(viewer, params.id, body);
  return { data: { done: true } };
});

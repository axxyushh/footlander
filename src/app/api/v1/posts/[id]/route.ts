import { cuidParam, route } from "@/server/api/route";
import { deletePost } from "@/server/community/service";

export const DELETE = route({ auth: "user", params: cuidParam }, async ({ viewer, params }) => {
  await deletePost(viewer, params.id);
  return { data: { deleted: true } };
});

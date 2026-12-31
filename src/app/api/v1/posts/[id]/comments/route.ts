import { cuidParam, route } from "@/server/api/route";
import { getViewer } from "@/server/auth/viewer";
import { addComment, commentInput, listComments } from "@/server/community/service";

export const GET = route({ params: cuidParam }, async ({ params }) => ({ data: await listComments(await getViewer(), params.id) }));
export const POST = route({ auth: "user", params: cuidParam, body: commentInput }, async ({ viewer, params, body }) => ({ data: { id: (await addComment(viewer, params.id, body.body)).id }, status: 201 }));

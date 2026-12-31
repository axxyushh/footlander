import { z } from "zod";
import { pageMeta, pageQuery, route } from "@/server/api/route";
import { createPost, feed, postInput } from "@/server/community/service";
import { getViewer } from "@/server/auth/viewer";

const query = pageQuery.extend({ fixture: z.coerce.number().int().optional(), competition: z.coerce.number().int().optional(), author: z.string().max(40).optional() });

export const GET = route({ query }, async ({ query: q }) => {
  const { posts, total } = await feed(await getViewer(), { page: q.page, pageSize: q.pageSize, fixtureId: q.fixture, competitionId: q.competition, authorId: q.author });
  return { data: posts, meta: pageMeta(q.page, q.pageSize, total) };
});
export const POST = route({ auth: "user", body: postInput }, async ({ viewer, body }) => ({ data: { id: (await createPost(viewer, body)).id }, status: 201 }));

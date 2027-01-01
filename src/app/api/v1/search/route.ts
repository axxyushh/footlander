import { z } from "zod";
import { route } from "@/server/api/route";
import { suggest } from "@/server/queries/search";

const query = z.object({ q: z.string().trim().min(2, "Type at least two letters.").max(80), kind: z.enum(["player", "club"]).optional() });
export const GET = route({ query, limit: { max: 120, windowSeconds: 60 }, cdnSeconds: 60 }, async ({ query }) => ({ data: await suggest(query.q, query.kind) }));

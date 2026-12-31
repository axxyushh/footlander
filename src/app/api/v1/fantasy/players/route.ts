import { z } from "zod";
import { pageQuery, route } from "@/server/api/route";
import { db } from "@/server/db";
import { fold } from "@/lib/text";

const query = pageQuery.extend({
  game: z.coerce.number().int().positive(),
  position: z.enum(["GOALKEEPER", "DEFENDER", "MIDFIELDER", "FORWARD"]).optional(),
  team: z.coerce.number().int().optional(),
  maxPrice: z.coerce.number().optional(),
  q: z.string().trim().max(60).optional(),
});
export const GET = route({ query }, async ({ query: q }) => ({
  data: await db.fantasyPlayer.findMany({
    where: { gameId: q.game, position: q.position, teamId: q.team, ...(q.maxPrice ? { price: { lte: q.maxPrice } } : {}), ...(q.q ? { player: { searchName: { contains: fold(q.q) } } } : {}) },
    include: { player: { select: { slug: true, shortName: true, fullName: true, currentTeam: { select: { id: true, shortName: true, name: true, colour: true, altColour: true } } } } },
    orderBy: [{ price: "desc" }, { playerId: "asc" }], take: q.pageSize, skip: (q.page - 1) * q.pageSize,
  }),
}));

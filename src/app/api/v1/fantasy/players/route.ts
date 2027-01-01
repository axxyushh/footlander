import { z } from "zod";
import { notFound } from "@/server/api/errors";
import { pageQuery, route } from "@/server/api/route";
import { db } from "@/server/db";
import { currentWeek, fantasyPlayers } from "@/server/queries/fantasy";

const query = pageQuery.extend({
  game: z.coerce.number().int().positive(),
  position: z.enum(["GOALKEEPER", "DEFENDER", "MIDFIELDER", "FORWARD"]).optional(),
  team: z.coerce.number().int().optional(),
  maxPrice: z.coerce.number().optional(),
  sort: z.enum(["points", "form", "past", "price", "cheap", "goals", "live"]).default("price"),
  q: z.string().trim().max(60).optional(),
});
export const GET = route({ query }, async ({ query: { game: gameId, ...f } }) => {
  const game = await db.fantasyGame.findUnique({ where: { id: gameId }, include: { gameweeks: { orderBy: { number: "asc" } } } });
  if (!game) throw notFound("Fantasy game");
  const { rows, total } = await fantasyPlayers(game, { ...f, q: f.q || undefined }, (await currentWeek(game))?.number);
  return { data: rows, meta: { page: f.page, total } };
});

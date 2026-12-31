import { db } from "@/server/db";
import { notFound } from "@/server/api/errors";
import { idParam, route } from "@/server/api/route";
import { getPlayer, playerCards } from "@/server/queries/players";

export const GET = route({ params: idParam, cdnSeconds: 300 }, async ({ params }) => {
  const player = await getPlayer(params.id);
  if (!player) throw notFound("Player");
  const [card] = await playerCards([player.id]);
  const sources = await db.externalMapping.findMany({ where: { entityType: "PLAYER", internalId: player.id }, select: { providerKey: true, externalId: true, confidence: true, method: true } });
  const { searchName: _searchName, transfers: _transfers, ...profile } = player;
  return { data: { ...profile, summary: card, sources } };
});

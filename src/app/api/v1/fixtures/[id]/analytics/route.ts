import { env } from "@/lib/env";
import { notFound } from "@/server/api/errors";
import { idParam, route } from "@/server/api/route";
import { db } from "@/server/db";
import { getFixtureActions } from "@/server/queries/actions";

/**
 * Shot coordinates for a match. Pass-level coordinates come from sources that forbid
 * redistribution, so the public API reports whether they exist but only the pages draw them.
 */
export const GET = route({ params: idParam, cdnSeconds: 60 }, async ({ params }) => {
  const f = await db.fixture.findUnique({ where: { id: params.id }, select: { id: true, hasActions: true, teamStats: true } });
  if (!f) throw notFound("Match");
  const source = await db.matchAction.findFirst({ where: { fixtureId: f.id }, select: { sourceKey: true } });
  const withheld = source?.sourceKey === "statsbomb" && env().APP_ENV === "production";
  const shots = withheld ? [] : await getFixtureActions(f.id, ["SHOT"]);
  const passes = await db.matchAction.count({ where: { fixtureId: f.id, type: "PASS" } });
  return { data: { shots, teamStats: f.teamStats.map((t) => ({ teamId: t.teamId, formation: t.formation, metrics: t.metrics })) }, meta: { available: f.hasActions, passCoordinates: passes > 0, withheld, source: source?.sourceKey ?? null, pitch: "105 x 68 metres, attacking towards x = 105" } };
});

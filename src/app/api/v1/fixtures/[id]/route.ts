import { notFound } from "@/server/api/errors";
import { idParam, route } from "@/server/api/route";
import { getFixture, toLiveState } from "@/server/queries/fixtures";

export const GET = route({ params: idParam }, async ({ params }) => {
  const f = await getFixture(params.id);
  if (!f) throw notFound("Match");
  return {
    data: {
      ...toLiveState(f),
      venue: f.venue,
      referee: f.referee,
      attendance: f.attendance,
      lineups: f.playerStats.map((p) => ({ teamId: p.teamId, player: p.player, started: p.started, shirtNumber: p.shirtNumber, position: p.position, minuteOn: p.minuteOn, minuteOff: p.minuteOff, goals: p.goals, assists: p.assists, metrics: p.metrics })),
    },
    meta: { sources: { fixture: f.sourceKey, events: f.eventsSource, statistics: f.statsSource } },
  };
});

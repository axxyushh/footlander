import { cached } from "../cache";
import { db } from "../db";
import { listFixtures } from "./fixtures";
import { getGoal, goalBuildUp } from "./goals";
import { searchPlayers, playerFilters } from "./players";

/** A different well-worked goal each day, from matches with pass coordinates. */
export function goalOfTheDay(day = new Date().toISOString().slice(0, 10)) {
  return cached(`goal-of-the-day:${day}`, 3600, async () => {
    const candidates = await db.$queryRaw<{ id: number }[]>`
      SELECT g.id FROM "Goal" g
      JOIN LATERAL (SELECT a.possession FROM "MatchAction" a WHERE a."fixtureId" = g."fixtureId" AND a.type = 'SHOT' AND a.success AND a."playerId" = g."scorerId" AND a.minute BETWEEN g.minute - 1 AND g.minute + 15 AND a.possession IS NOT NULL LIMIT 1) s ON TRUE
      JOIN LATERAL (SELECT count(*) AS n FROM "MatchAction" p WHERE p."fixtureId" = g."fixtureId" AND p.type = 'PASS' AND p.possession = s.possession) p ON p.n BETWEEN 8 AND 18
      WHERE g.type = 'Open play' AND g.xg IS NOT NULL ORDER BY g.id`;
    if (candidates.length === 0) return null;
    const seed = [...day].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const goal = await getGoal(candidates[seed % candidates.length]!.id);
    if (!goal) return null;
    const steps = await goalBuildUp(goal.fixtureId, goal.teamId, goal.minute, goal.scorerId);
    return steps.length ? { goal, steps } : null;
  });
}

export const counts = () =>
  cached("counts", 900, async () => {
    const [players, matches, goals, competitions] = await Promise.all([db.player.count({ where: { isDemo: false } }), db.fixture.count({ where: { isReplay: false, isDemo: false } }), db.goal.count({ where: { fixture: { isDemo: false } } }), db.competition.count({ where: { isDemo: false } })]);
    return { players, matches, goals, competitions };
  });

export async function homeData() {
  const now = new Date();
  const season = await cached("latest-season", 600, async () => (await db.season.findFirst({ where: { isCurrent: true, competition: { kind: "LEAGUE", gender: "MEN" }, playerStats: { some: {} } }, orderBy: [{ competition: { isDemo: "asc" } }, { startYear: "desc" }, { competition: { tier: "asc" } }] }))?.startYear ?? null);
  const [live, next, latest, scorers, totals, feature] = await Promise.all([
    listFixtures({ status: { in: ["LIVE", "HALF_TIME"] } }, { take: 6 }),
    listFixtures({ status: "SCHEDULED", isReplay: false, kickoffAt: { gte: now } }, { take: 6 }),
    listFixtures({ status: "FINISHED", isReplay: false, kickoffAt: { lte: now } }, { take: 6, order: "desc" }),
    searchPlayers(playerFilters.parse({ ...(season ? { season } : {}), sort: "goals", pageSize: 4 })),
    counts(),
    goalOfTheDay(),
  ]);
  return { live, next, latest, scorers: scorers.players, season, counts: totals, feature };
}

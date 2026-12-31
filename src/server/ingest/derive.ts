import type { ProviderKey } from "../providers/registry";
import { db } from "../db";
import { buildTable } from "./standings";

/** Computes the table for a round-robin season whose provider supplies results but no standings. */
export async function deriveStandings(seasonId: number, sourceKey: ProviderKey): Promise<void> {
  const fixtures = await db.fixture.findMany({ where: { seasonId, isReplay: false }, select: { homeTeamId: true, awayTeamId: true, homeGoals: true, awayGoals: true, kickoffAt: true, status: true } });
  const teams = new Set(fixtures.flatMap((f) => [f.homeTeamId, f.awayTeamId]));
  const table = buildTable(fixtures.filter((f) => f.status === "FINISHED"), teams);
  await db.$transaction([
    db.teamSeason.deleteMany({ where: { seasonId, sourceKey } }),
    db.teamSeason.createMany({ data: table.map((r) => ({ ...r, seasonId, sourceKey })), skipDuplicates: true }),
  ]);
}

/**
 * Season totals from match rows, for seasons where every match has player statistics.
 * Core numbers from a better source are kept; only the metrics it lacks are filled in.
 */
export async function deriveSeasonTotals(seasonId: number, sourceKey: ProviderKey): Promise<number> {
  return db.$executeRaw`
    WITH metric AS (
      SELECT m."playerId", m."teamId", e.key, sum(e.value::numeric) AS total
      FROM "PlayerMatchStats" m JOIN "Fixture" f ON f.id = m."fixtureId", jsonb_each_text(m.metrics) e
      WHERE f."seasonId" = ${seasonId} AND NOT f."isReplay" AND f.status = 'FINISHED'
      GROUP BY 1, 2, 3
    ), packed AS (
      SELECT "playerId", "teamId", jsonb_object_agg(key, trim_scale(round(total, 3))) AS metrics FROM metric GROUP BY 1, 2
    ), core AS (
      SELECT m."playerId", m."teamId",
        count(*) FILTER (WHERE m.started OR m."minuteOn" IS NOT NULL)::int AS appearances,
        count(*) FILTER (WHERE m.started)::int AS starts,
        sum(m.minutes)::int AS minutes, sum(m.goals)::int AS goals, sum(m.assists)::int AS assists,
        sum(m."yellowCards")::int AS yellow, sum(m."redCards")::int AS red
      FROM "PlayerMatchStats" m JOIN "Fixture" f ON f.id = m."fixtureId"
      WHERE f."seasonId" = ${seasonId} AND NOT f."isReplay" AND f.status = 'FINISHED'
      GROUP BY 1, 2
    )
    INSERT INTO "PlayerSeasonStats" ("playerId", "teamId", "seasonId", "startYear", appearances, starts, minutes, goals, assists, "yellowCards", "redCards", metrics, "sourceKey", "updatedAt")
    SELECT c."playerId", c."teamId", s.id, s."startYear", c.appearances, c.starts, c.minutes, c.goals, c.assists, c.yellow, c.red, coalesce(p.metrics, '{}'), ${sourceKey}, now()
    FROM core c JOIN "Season" s ON s.id = ${seasonId} LEFT JOIN packed p USING ("playerId", "teamId")
    WHERE c.appearances > 0
    ON CONFLICT ("playerId", "teamId", "seasonId") DO UPDATE SET
      metrics = excluded.metrics || "PlayerSeasonStats".metrics,
      minutes = coalesce("PlayerSeasonStats".minutes, excluded.minutes),
      assists = coalesce("PlayerSeasonStats".assists, excluded.assists),
      "updatedAt" = now()`;
}

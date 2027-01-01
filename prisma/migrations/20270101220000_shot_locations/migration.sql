-- Data only. Since June 2026 11footy's shots without expected goals are measured from the wrong goal at half
-- scale: a penalty, 12 m out in every other match, sits at 58.5 m. They average about 59 m in each match, and real shots 90 m.
WITH wrong AS (
  SELECT a."fixtureId" FROM "MatchAction" a JOIN "Fixture" f ON f.id = a."fixtureId"
  WHERE a.type = 'SHOT' AND a."sourceKey" = '11footy' AND a.xg IS NULL AND f."kickoffAt" >= '2026-06-01'
  GROUP BY a."fixtureId" HAVING avg(a.x) < 75
), goals AS (
  UPDATE "Goal" SET x = 210 - 2 * x WHERE "sourceKey" = '11footy' AND x >= 52.5 AND xg IS NULL AND "fixtureId" IN (SELECT "fixtureId" FROM wrong)
)
UPDATE "MatchAction" SET x = 210 - 2 * x WHERE type = 'SHOT' AND "sourceKey" = '11footy' AND xg IS NULL AND x >= 52.5 AND "fixtureId" IN (SELECT "fixtureId" FROM wrong);

-- The source merges two feeds, and one shot can appear in both. The copy without expected goals goes, one for one.
WITH pairs AS (
  SELECT a.id AS copy, b.id AS kept, abs(a.minute - b.minute) AS gap, sqrt((a.x - b.x) ^ 2 + (a.y - b.y) ^ 2) AS apart
  FROM "MatchAction" a JOIN "MatchAction" b ON b."fixtureId" = a."fixtureId" AND b."playerId" = a."playerId" AND b.type = 'SHOT' AND b."sourceKey" = '11footy'
  WHERE a.type = 'SHOT' AND a."sourceKey" = '11footy' AND a.xg IS NULL AND b.xg IS NOT NULL AND a.success = b.success
), same AS (
  -- For goals, either the minute or the place is enough. Other shots need both.
  SELECT * FROM pairs p JOIN "MatchAction" a ON a.id = p.copy WHERE CASE WHEN a.success THEN p.gap <= 1 OR p.apart < 6 ELSE p.gap <= 1 AND p.apart < 6 END
), ranked AS (
  SELECT copy, row_number() OVER (PARTITION BY copy ORDER BY apart, gap, kept) AS mine, row_number() OVER (PARTITION BY kept ORDER BY apart, gap, copy) AS theirs FROM same
)
DELETE FROM "MatchAction" WHERE id IN (SELECT copy FROM ranked WHERE mine = 1 AND theirs = 1);

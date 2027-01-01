-- Season rows held zeros where the source had no figures, such as no goals for anyone in La Liga before 2004.
BEGIN;
-- Goals and penalties from the matches, where the season table misses some.
CREATE TEMP TABLE scored ON COMMIT DROP AS
  SELECT g."scorerId" AS player, g."teamId" AS team, g."seasonId" AS season, count(*)::int AS goals, (count(*) FILTER (WHERE g.type = 'Penalty'))::int AS pens
  FROM "Goal" g JOIN "Fixture" f ON f.id = g."fixtureId" WHERE NOT g."isOwnGoal" AND g."scorerId" IS NOT NULL AND NOT f."isReplay" GROUP BY 1, 2, 3;

-- How much of a season the source's detail covers: the goals in its rows against the goals in the matches. Cups get more room, because it leaves out qualifying rounds.
CREATE TEMP TABLE season_detail ON COMMIT DROP AS
  SELECT s."seasonId" AS season,
    sum(s.goals) < (CASE WHEN min(c.kind::text) = 'LEAGUE' THEN 0.9 ELSE 0.7 END) * sum(coalesce(x.goals, 0)) AS thin,
    coalesce(sum(s.assists), 0) = 0 AS no_assists, coalesce(sum(s."yellowCards"), 0) = 0 AS no_yellows, coalesce(sum(s."redCards"), 0) = 0 AS no_reds,
    coalesce(sum((s.metrics->>'shots')::numeric), 0) = 0 AS no_shots, coalesce(sum((s.metrics->>'keyPasses')::numeric), 0) = 0 AS no_passes,
    coalesce(sum((s.metrics->>'foulsCommitted')::numeric), 0) = 0 AS no_fouls, coalesce(sum((s.metrics->>'foulsSuffered')::numeric), 0) = 0 AS no_fouled,
    coalesce(sum((s.metrics->>'penaltiesScored')::numeric), 0) < 0.8 * sum(coalesce(x.pens, 0)) AS no_penalties
  FROM "PlayerSeasonStats" s JOIN "Season" z ON z.id = s."seasonId" JOIN "Competition" c ON c.id = z."competitionId"
    LEFT JOIN scored x ON x.player = s."playerId" AND x.team = s."teamId" AND x.season = s."seasonId"
  WHERE s."sourceKey" = '11footy' AND s.assists IS NOT NULL GROUP BY 1 HAVING sum(s.appearances) >= 200;

-- A whole season of zeros, or half a season of figures, is a gap in the source and not a fact about its players.
UPDATE "PlayerSeasonStats" s SET
  assists = CASE WHEN d.thin OR d.no_assists THEN NULL ELSE s.assists END,
  "yellowCards" = CASE WHEN d.thin OR d.no_yellows THEN NULL ELSE s."yellowCards" END,
  "redCards" = CASE WHEN d.thin OR d.no_reds THEN NULL ELSE s."redCards" END,
  metrics = s.metrics - (
    CASE WHEN d.thin OR d.no_shots THEN ARRAY['shots', 'shotsOnTarget'] ELSE '{}'::text[] END
    || CASE WHEN d.thin OR d.no_passes THEN ARRAY['keyPasses'] ELSE '{}'::text[] END
    || CASE WHEN d.thin OR d.no_fouls THEN ARRAY['foulsCommitted'] ELSE '{}'::text[] END
    || CASE WHEN d.thin OR d.no_fouled THEN ARRAY['foulsSuffered'] ELSE '{}'::text[] END
    || CASE WHEN d.thin THEN ARRAY['saves', 'goalsConceded'] ELSE '{}'::text[] END
    || CASE WHEN d.thin OR d.no_penalties THEN ARRAY['penaltiesTaken'] ELSE '{}'::text[] END)
FROM season_detail d WHERE d.season = s."seasonId" AND s."sourceKey" = '11footy';

-- Rows with no detail at all say nothing about penalties taken either.
UPDATE "PlayerSeasonStats" s SET metrics = s.metrics - 'penaltiesTaken' WHERE s."sourceKey" = '11footy' AND s.assists IS NULL AND s.metrics ? 'penaltiesTaken' AND NOT s.metrics ? 'shots';

UPDATE "PlayerSeasonStats" s SET
  goals = greatest(s.goals, coalesce(x.goals, 0)),
  metrics = s.metrics || jsonb_build_object('penaltiesScored', greatest(coalesce((s.metrics->>'penaltiesScored')::int, 0), coalesce(x.pens, 0)))
FROM "PlayerSeasonStats" o LEFT JOIN scored x ON x.player = o."playerId" AND x.team = o."teamId" AND x.season = o."seasonId"
WHERE o.id = s.id AND s."sourceKey" IN ('11footy', 'fjelstul')
  AND (s.goals < coalesce(x.goals, 0) OR coalesce((s.metrics->>'penaltiesScored')::int, -1) < coalesce(x.pens, 0));

UPDATE "PlayerSeasonStats" s SET metrics = s.metrics - 'penaltiesTaken' WHERE (s.metrics->>'penaltiesTaken')::int < (s.metrics->>'penaltiesScored')::int;

-- More starts than eleven a side means the source marked substitutes as starters.
UPDATE "PlayerSeasonStats" s SET starts = NULL
FROM (SELECT t."seasonId" AS season FROM "PlayerSeasonStats" t WHERE t."sourceKey" = '11footy' GROUP BY 1
      HAVING sum(t.starts) > 1.02 * 22 * (SELECT count(*) FROM "Fixture" f WHERE f."seasonId" = t."seasonId" AND f.status = 'FINISHED' AND NOT f."isReplay")) o
WHERE o.season = s."seasonId" AND s."sourceKey" = '11footy';
COMMIT;

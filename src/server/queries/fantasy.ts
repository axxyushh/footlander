import { Prisma, type PositionGroup } from "@/generated/prisma/client";
import { db } from "../db";
import { livePoints } from "../fantasy/scoring";
import { nameMatches } from "./players";

export const FANTASY_SORTS = { points: "Points this season", form: "Form", past: "Points last season", price: "Price, highest", cheap: "Price, lowest", goals: "Goals this season", live: "Points today" } as const;
export type FantasySort = keyof typeof FANTASY_SORTS;

export interface FantasyRow {
  playerId: number;
  position: PositionGroup;
  teamId: number;
  price: number;
  slug: string;
  name: string;
  shortName: string;
  photoUrl: string | null;
  team: { name: string; shortName: string; colour: string | null; altColour: string | null };
  /** From this game's ledger. */
  points: number;
  /** Average of the last five matches played. */
  form: number | null;
  goals: number;
  assists: number;
  matches: number;
  /** Newest first, seasons before the current one. Points are null when that season has no line-ups to score. */
  past: { startYear: number; points: number | null; goals: number; assists: number | null; matches: number }[];
  live: number | null;
}

export interface FantasyFilter { q?: string; position?: PositionGroup; team?: number; maxPrice?: number; sort?: FantasySort; page?: number; pageSize?: number; ids?: number[] }

/** Players in a game, with this season's points, recent form, earlier seasons and points from matches being played. */
export async function fantasyPlayers(game: { id: number; seasonId: number; rules: unknown }, f: FantasyFilter, matchday?: number): Promise<{ rows: FantasyRow[]; total: number }> {
  const live = matchday ? await livePoints(game, matchday) : new Map<number, { points: number }>();
  const where = [Prisma.sql`fp."gameId" = ${game.id}`];
  if (f.q) where.push(nameMatches(Prisma.sql`p."searchName"`, f.q));
  if (f.position) where.push(Prisma.sql`fp.position = ${f.position}::"PositionGroup"`);
  if (f.team) where.push(Prisma.sql`fp."teamId" = ${f.team}`);
  if (f.maxPrice !== undefined) where.push(Prisma.sql`fp.price <= ${f.maxPrice}`);
  if (f.ids) where.push(Prisma.sql`fp."playerId" = ANY(${f.ids}::int[])`);
  const size = f.pageSize ?? 50;
  const now = JSON.stringify([...live].map(([id, v]) => ({ id, points: v.points })));
  const order: Record<FantasySort, Prisma.Sql> = {
    points: Prisma.sql`points DESC`, form: Prisma.sql`form DESC NULLS LAST`, past: Prisma.sql`"lastPoints" DESC NULLS LAST`, price: Prisma.sql`fp.price DESC`, cheap: Prisma.sql`fp.price`, goals: Prisma.sql`goals DESC`, live: Prisma.sql`live DESC NULLS LAST`,
  };
  const rows = await db.$queryRaw<(Omit<FantasyRow, "past" | "team"> & { teamName: string; teamShort: string; colour: string | null; altColour: string | null; total: number })[]>`
    WITH cur AS (SELECT "startYear" FROM "Season" WHERE id = ${game.seasonId}),
    last AS (SELECT s."playerId", max(s.points) AS points FROM "PlayerFantasySeason" s, cur WHERE s."startYear" = cur."startYear" - 1 GROUP BY 1),
    now AS (SELECT * FROM jsonb_to_recordset(${now}::jsonb) AS x(id int, points int))
    SELECT fp."playerId", fp.position, fp."teamId", fp.price, p.slug, p."fullName" AS name, p."shortName", p."photoUrl",
      t.name AS "teamName", t."shortName" AS "teamShort", t.colour, t."altColour",
      coalesce(h.points, 0)::int AS points, coalesce(h.goals, 0)::int AS goals, coalesce(h.assists, 0)::int AS assists, coalesce(h.matches, 0)::int AS matches,
      (SELECT round(avg(v), 1)::float8 FROM unnest(h.history[greatest(1, cardinality(h.history) - 4):]) v) AS form,
      last.points AS "lastPoints", now.points AS live, count(*) OVER ()::int AS total
    FROM "FantasyPlayer" fp JOIN "Player" p ON p.id = fp."playerId" JOIN "Team" t ON t.id = fp."teamId"
    LEFT JOIN "PlayerFantasySeason" h ON h."playerId" = fp."playerId" AND h."seasonId" = ${game.seasonId}
    LEFT JOIN last ON last."playerId" = fp."playerId" LEFT JOIN now ON now.id = fp."playerId"
    WHERE ${Prisma.join(where, " AND ")}
    ORDER BY ${order[f.sort ?? "points"]}, fp.price DESC, fp."playerId" LIMIT ${size} OFFSET ${((f.page ?? 1) - 1) * size}`;
  const ids = rows.map((r) => r.playerId);
  const past = await db.$queryRaw<{ playerId: number; startYear: number; points: number | null; goals: number; assists: number | null; matches: number }[]>`
    SELECT s."playerId", s."startYear", sum(s.goals)::int AS goals, sum(s.assists)::int AS assists, sum(s.appearances)::int AS matches, max(h.points)::int AS points
    FROM "PlayerSeasonStats" s JOIN "Season" se ON se.id = s."seasonId" JOIN "Competition" c ON c.id = se."competitionId" AND c.kind = 'LEAGUE'
    LEFT JOIN "PlayerFantasySeason" h ON h."playerId" = s."playerId" AND h."seasonId" = s."seasonId"
    WHERE s."playerId" = ANY(${ids}::int[]) AND s."startYear" < (SELECT "startYear" FROM "Season" WHERE id = ${game.seasonId})
    GROUP BY 1, 2 ORDER BY 2 DESC`;
  const byPlayer = Map.groupBy(past, (x) => x.playerId);
  return {
    total: rows[0]?.total ?? 0,
    rows: rows.map(({ teamName, teamShort, colour, altColour, total: _total, ...r }) => ({ ...r, team: { name: teamName, shortName: teamShort, colour, altColour }, past: (byPlayer.get(r.playerId) ?? []).map(({ playerId: _id, ...x }) => x) })),
  };
}

/** The gameweek under way or just played, and its matches. */
export async function currentWeek(game: { seasonId: number; gameweeks: { number: number; deadline: Date; endsAt: Date }[] }) {
  const now = Date.now();
  const week = game.gameweeks.filter((g) => g.deadline.getTime() <= now).at(-1);
  return week && now < week.endsAt.getTime() + 12 * 3_600_000 ? week : null;
}

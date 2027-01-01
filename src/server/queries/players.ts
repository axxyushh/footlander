import { cache } from "react";
import { z } from "zod";
import { fold } from "@/lib/text";
import { METRICS, sumRows, type PositionGroupKey, type StatLine, type StatRow, type Totals } from "@/lib/metrics";
import { cached } from "../cache";
import { db, Prisma } from "../db";

export const playerFilters = z.object({
  q: z.string().trim().max(80).optional(),
  position: z.enum(["GOALKEEPER", "DEFENDER", "MIDFIELDER", "FORWARD"]).optional().catch(undefined),
  nationality: z.string().regex(/^[a-z-]{2,7}$/).optional().catch(undefined),
  team: z.string().max(120).optional(),
  competition: z.string().max(80).optional(),
  season: z.coerce.number().int().min(1900).max(2100).optional().catch(undefined),
  gender: z.enum(["MEN", "WOMEN"]).optional().catch(undefined),
  minAge: z.coerce.number().int().min(14).max(60).optional().catch(undefined),
  maxAge: z.coerce.number().int().min(14).max(60).optional().catch(undefined),
  sort: z.enum(["goals", "assists", "appearances", "minutes", "xg", "value", "name", "youngest"]).default("goals").catch("goals"),
  page: z.coerce.number().int().min(1).max(5_000).default(1).catch(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24).catch(24),
});
export type PlayerFilters = z.infer<typeof playerFilters>;

export interface PlayerCardData {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  gender: "MEN" | "WOMEN";
  birthDate: string | null;
  nationality: string | null;
  nationalityCode: string | null;
  position: PositionGroupKey | null;
  heightCm: number | null;
  shirtNumber: number | null;
  photoUrl: string | null;
  photoCredit: string | null;
  isDemo: boolean;
  team: { name: string; shortName: string; slug: string; colour: string | null; altColour: string | null; badgeUrl: string | null; kind: string; countryCode: string | null; isCurrent: boolean } | null;
  /** From the player's article, when our matches do not show a present club. Null means none. */
  club: string | null | undefined;
  /** `whole` covers every competition, club and country. Otherwise only the ones we hold are counted. Assists are always from those. */
  stats: { appearances: number; goals: number; assists: number | null; minutes: number | null; xg: number | null; cleanSheets: number | null; whole: boolean } | null;
  marketValue: number | null;
}

interface CardRow {
  id: number;
  slug: string;
  fullName: string;
  shortName: string;
  gender: "MEN" | "WOMEN";
  birthDate: Date | null;
  nationality: string | null;
  nationalityCode: string | null;
  positionGroup: PositionGroupKey | null;
  heightCm: number | null;
  shirtNumber: number | null;
  photoUrl: string | null;
  photoCredit: string | null;
  isDemo: boolean;
  appearances: number | null;
  goals: number | null;
  assists: number | null;
  minutes: number | null;
  xg: number | null;
  cleanSheets: number | null;
  value: number | null;
  whole: boolean;
  hasCareer: boolean;
  careerClub: string | null;
  t: { name: string; shortName: string; slug: string; colour: string | null; altColour: string | null; badgeUrl: string | null; kind: string; countryCode: string | null } | null;
  isCurrent: boolean;
  total: number;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

function toCard(r: CardRow): PlayerCardData {
  return {
    id: r.id,
    slug: r.slug,
    name: r.fullName,
    shortName: r.shortName,
    gender: r.gender,
    birthDate: iso(r.birthDate),
    nationality: r.nationality,
    nationalityCode: r.nationalityCode,
    position: r.positionGroup,
    heightCm: r.heightCm,
    shirtNumber: r.shirtNumber,
    photoUrl: r.photoUrl,
    photoCredit: r.photoCredit,
    isDemo: r.isDemo,
    team: r.t ? { ...r.t, isCurrent: r.isCurrent } : null,
    club: r.isCurrent || !r.hasCareer ? undefined : r.careerClub,
    stats: r.appearances === null ? null : { appearances: r.appearances, goals: r.goals ?? 0, assists: r.assists, minutes: r.minutes, xg: r.xg, cleanSheets: r.cleanSheets, whole: r.whole },
    marketValue: r.value,
  };
}

/** Without a filter, cards show whole careers where we know them, and are sorted by what they show. */
const sorts = (scoped: boolean): Record<PlayerFilters["sort"], Prisma.Sql> => ({
  goals: scoped ? Prisma.sql`s.goals DESC NULLS LAST, s.appearances DESC NULLS LAST` : Prisma.sql`coalesce(c.goals, s.goals) DESC NULLS LAST, s.appearances DESC NULLS LAST`,
  assists: Prisma.sql`s.assists DESC NULLS LAST, s.appearances DESC NULLS LAST`,
  appearances: scoped ? Prisma.sql`s.appearances DESC NULLS LAST` : Prisma.sql`coalesce(c.apps, s.appearances) DESC NULLS LAST`,
  minutes: Prisma.sql`s.minutes DESC NULLS LAST`,
  xg: Prisma.sql`s.xg DESC NULLS LAST`,
  value: Prisma.sql`v.amount DESC NULLS LAST`,
  name: Prisma.sql`p."searchName"`,
  youngest: Prisma.sql`p."birthDate" DESC NULLS LAST`,
});

/** Every word of the query must appear in the name, which the trigram index answers quickly. */
export function nameMatches(column: Prisma.Sql, q: string): Prisma.Sql {
  const words = fold(q).split(" ").filter(Boolean).slice(0, 6);
  if (words.length === 0) return Prisma.sql`FALSE`;
  return Prisma.join(words.map((w) => Prisma.sql`${column} LIKE ${`%${w}%`}`), " AND ");
}

export async function searchPlayers(f: PlayerFilters): Promise<{ players: PlayerCardData[]; total: number }> {
  return cached(`players:${JSON.stringify(f)}`, 300, async () => {
    const scoped = Boolean(f.season || f.competition || f.team);
    const counted = Boolean(f.season || f.competition);
    const statWhere = [Prisma.sql`TRUE`];
    if (f.season) statWhere.push(Prisma.sql`x."startYear" = ${f.season}`);
    if (f.competition) statWhere.push(Prisma.sql`x."seasonId" IN (SELECT s0.id FROM "Season" s0 JOIN "Competition" c0 ON c0.id = s0."competitionId" WHERE c0.slug = ${f.competition})`);
    // Without a season, a club filter means the club's present squad. With one, it means that year's.
    if (f.team && f.season) statWhere.push(Prisma.sql`x."teamId" = (SELECT id FROM "Team" WHERE slug = ${f.team})`);
    const where = [Prisma.sql`TRUE`];
    if (f.q) where.push(nameMatches(Prisma.sql`p."searchName"`, f.q));
    if (f.position) where.push(Prisma.sql`p."positionGroup" = ${f.position}::"PositionGroup"`);
    if (f.nationality) where.push(Prisma.sql`p."nationalityCode" = ${f.nationality}`);
    if (f.gender) where.push(Prisma.sql`p.gender = ${f.gender}::"Gender"`);
    if (f.minAge) where.push(Prisma.sql`p."birthDate" <= (now() - make_interval(years => ${f.minAge}::int))::date`);
    if (f.maxAge) where.push(Prisma.sql`p."birthDate" > (now() - make_interval(years => ${f.maxAge + 1}::int))::date`);
    if (f.team && !f.season) where.push(Prisma.sql`(p."currentTeamId" = (SELECT id FROM "Team" WHERE slug = ${f.team}) OR p."nationalTeamId" = (SELECT id FROM "Team" WHERE slug = ${f.team}))`);
    if (f.season || f.competition) where.push(Prisma.sql`s."playerId" IS NOT NULL`);
    const rows = await db.$queryRaw<CardRow[]>`
      WITH s AS (
        SELECT x."playerId", sum(x.appearances)::int AS appearances, sum(x.goals)::int AS goals, sum(x.assists)::int AS assists, sum(x.minutes)::int AS minutes,
          sum((x.metrics->>'xg')::float) AS xg, sum((x.metrics->>'cleanSheets')::float)::int AS "cleanSheets",
          (array_agg(x."teamId" ORDER BY x."startYear" DESC, x.appearances DESC))[1] AS "teamId"
        FROM "PlayerSeasonStats" x WHERE ${Prisma.join(statWhere, " AND ")} GROUP BY 1
      ), page AS (
        SELECT p.id, count(*) OVER ()::int AS total, row_number() OVER (ORDER BY ${sorts(counted)[f.sort]}, p.id) AS rank
        FROM "Player" p LEFT JOIN s ON s."playerId" = p.id LEFT JOIN "PlayerCareer" c ON c."playerId" = p.id
        LEFT JOIN LATERAL (SELECT amount FROM "MarketValue" mv WHERE mv."playerId" = p.id ORDER BY date DESC LIMIT 1) v ON ${f.sort === "value"}
        WHERE ${Prisma.join(where, " AND ")}
        ORDER BY rank LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}
      )
      SELECT p.*, CASE WHEN ${!counted} THEN coalesce(c.apps, s.appearances) ELSE s.appearances END AS appearances, CASE WHEN ${!counted} THEN coalesce(c.goals, s.goals) ELSE s.goals END AS goals,
        (${!counted} AND c.apps IS NOT NULL) AS whole, c."playerId" IS NOT NULL AS "hasCareer", c.club AS "careerClub", s.assists, s.minutes, s.xg, s."cleanSheets", page.total,
        (SELECT amount FROM "MarketValue" mv WHERE mv."playerId" = p.id ORDER BY date DESC LIMIT 1) AS value,
        (t.id IS NOT NULL AND t.id = p."currentTeamId") AS "isCurrent",
        CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object('name', t.name, 'shortName', t."shortName", 'slug', t.slug, 'colour', t.colour, 'altColour', t."altColour", 'badgeUrl', t."badgeUrl", 'kind', t.kind, 'countryCode', t."countryCode") END AS t
      FROM page JOIN "Player" p ON p.id = page.id LEFT JOIN s ON s."playerId" = p.id LEFT JOIN "PlayerCareer" c ON c."playerId" = p.id
      LEFT JOIN "Team" t ON t.id = ${scoped ? Prisma.sql`coalesce(s."teamId", p."currentTeamId", p."nationalTeamId")` : Prisma.sql`coalesce(p."currentTeamId", c."clubTeamId", s."teamId", p."nationalTeamId")`}
      ORDER BY page.rank`;
    return { players: rows.map(toCard), total: rows[0]?.total ?? 0 };
  });
}

export async function playerCards(ids: number[]): Promise<PlayerCardData[]> {
  if (ids.length === 0) return [];
  const rows = await db.$queryRaw<CardRow[]>`
    SELECT p.*, coalesce(c.apps, s.appearances) AS appearances, coalesce(c.goals, s.goals) AS goals, s.assists, s.minutes, s.xg, s."cleanSheets",
      c.apps IS NOT NULL AS whole, c."playerId" IS NOT NULL AS "hasCareer", c.club AS "careerClub", 0 AS total, NULL::float AS value, (t.id IS NOT NULL AND t.id = p."currentTeamId") AS "isCurrent",
      CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object('name', t.name, 'shortName', t."shortName", 'slug', t.slug, 'colour', t.colour, 'altColour', t."altColour", 'badgeUrl', t."badgeUrl", 'kind', t.kind, 'countryCode', t."countryCode") END AS t
    FROM "Player" p LEFT JOIN LATERAL (
      SELECT sum(appearances)::int AS appearances, sum(goals)::int AS goals, sum(assists)::int AS assists, sum(minutes)::int AS minutes,
        sum((metrics->>'xg')::float) AS xg, sum((metrics->>'cleanSheets')::float)::int AS "cleanSheets"
      FROM "PlayerSeasonStats" x WHERE x."playerId" = p.id) s ON TRUE
    LEFT JOIN "PlayerCareer" c ON c."playerId" = p.id
    LEFT JOIN "Team" t ON t.id = coalesce(p."currentTeamId", c."clubTeamId", p."nationalTeamId")
    WHERE p.id = ANY(${ids}::int[])`;
  const order = new Map(ids.map((id, i) => [id, i]));
  return rows.map(toCard).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

export interface Facets {
  competitions: { slug: string; name: string; gender: "MEN" | "WOMEN" }[];
  seasons: number[];
  nationalities: { code: string; name: string }[];
  hasMarketValues: boolean;
}

export function playerFacets(): Promise<Facets> {
  return cached("player-facets", 3600, async () => {
    const [competitions, seasons, nationalities, values] = await Promise.all([
      db.competition.findMany({ where: { seasons: { some: { playerStats: { some: {} } } } }, select: { slug: true, name: true, gender: true }, orderBy: [{ gender: "asc" }, { tier: "asc" }, { name: "asc" }] }),
      db.$queryRaw<{ y: number }[]>`SELECT DISTINCT "startYear" AS y FROM "PlayerSeasonStats" ORDER BY 1 DESC`,
      db.$queryRaw<{ code: string; name: string }[]>`SELECT "nationalityCode" AS code, mode() WITHIN GROUP (ORDER BY nationality) AS name FROM "Player" WHERE "nationalityCode" IS NOT NULL GROUP BY 1 ORDER BY 2`,
      db.marketValue.count({ take: 1 }),
    ]);
    return { competitions, seasons: seasons.map((s) => s.y), nationalities, hasMarketValues: values > 0 };
  });
}

// ── Profile ──

export const getPlayer = cache(async (key: string | number) => {
  return db.player.findUnique({
    where: typeof key === "number" ? { id: key } : { slug: key },
    include: {
      currentTeam: true,
      nationalTeam: true,
      career: { include: { clubTeam: true } },
      achievements: { orderBy: { year: "desc" } },
      teamHistory: { include: { team: true }, orderBy: { fromDate: "desc" } },
      transfers: { include: { fromTeam: true, toTeam: true }, orderBy: { date: "desc" } },
      marketValues: { orderBy: { date: "asc" } },
    },
  });
});
export type PlayerProfile = NonNullable<Awaited<ReturnType<typeof getPlayer>>>;

export const getSeasonRows = cache(async (playerId: number) => {
  return db.playerSeasonStats.findMany({
    where: { playerId },
    include: { season: { include: { competition: true } }, team: true },
    orderBy: [{ startYear: "desc" }, { appearances: "desc" }],
  });
});
export type SeasonRow = Awaited<ReturnType<typeof getSeasonRows>>[number];

export interface Scope {
  season?: number;
  competition?: string;
  team?: string;
}

/** The single definition of "the current selection". Every panel on a profile filters through it. */
export function inScope(row: { startYear: number; season: { competition: { slug: string } }; team: { slug: string } }, scope: Scope): boolean {
  return (
    (!scope.season || row.startYear === scope.season) &&
    (!scope.competition || row.season.competition.slug === scope.competition) &&
    (!scope.team || row.team.slug === scope.team)
  );
}

export function fixtureScope(scope: Scope): Prisma.FixtureWhereInput {
  return {
    isReplay: false,
    ...(scope.season ? { season: { startYear: scope.season } } : {}),
    ...(scope.competition ? { competition: { slug: scope.competition } } : {}),
  };
}

export async function getMatchLog(playerId: number, scope: Scope, take = 20) {
  const where: Prisma.PlayerMatchStatsWhereInput = {
    playerId,
    OR: [{ started: true }, { minuteOn: { not: null } }],
    fixture: { ...fixtureScope(scope), status: "FINISHED" },
    ...(scope.team ? { team: { slug: scope.team } } : {}),
  };
  const [rows, total] = await Promise.all([
    db.playerMatchStats.findMany({ where, include: { fixture: { include: { homeTeam: true, awayTeam: true, competition: true } } }, orderBy: { fixture: { kickoffAt: "desc" } }, take }),
    db.playerMatchStats.count({ where }),
  ]);
  return { rows, total };
}

/** The player's match in progress, if any. Replays are left out: they are not live football. */
export async function getLiveAppearance(playerId: number) {
  return db.playerMatchStats.findFirst({
    where: { playerId, fixture: { status: { in: ["LIVE", "HALF_TIME"] }, isReplay: false } },
    include: { fixture: { include: { homeTeam: true, awayTeam: true, competition: true } } },
  });
}

// ── Percentiles ──

export interface Percentile {
  key: string;
  value: number;
  percentile: number;
}

export interface PercentileResult {
  peers: number;
  minMinutes: number;
  competition: string;
  season: string;
  rows: Percentile[];
}

/** Share of peers this value beats, counting ties as half. */
export function percentileRank(values: number[], value: number, lowerIsBetter = false): number {
  if (values.length === 0) return 50;
  let below = 0;
  let equal = 0;
  for (const v of values) {
    if (v === value) equal++;
    else if (lowerIsBetter ? v > value : v < value) below++;
  }
  return Math.round((100 * (below + equal / 2)) / values.length);
}

/** Counts per 90 minutes; rates as they are. Playing time and rare events are left out. */
export function comparableLine(line: StatLine, position: PositionGroupKey, cover: Totals["cover"] = {}): StatLine {
  const out: StatLine = {};
  for (const m of METRICS) {
    if (m.group === "Playing time" || (m.only && !m.only.includes(position)) || ["redCards", "penaltiesTaken", "penaltiesScored"].includes(m.key)) continue;
    const value = line[m.key];
    if (value === undefined) continue;
    if (m.kind === "rate") out[m.key] = value;
    else {
      // A metric recorded for part of a career is divided by the minutes of that part.
      const minutes = m.key in cover ? cover[m.key]!.minutes : line.minutes;
      if (minutes) out[m.key] = (value * 90) / minutes;
    }
  }
  return out;
}

/**
 * Compares a player with others in the same position group, competition and season who played
 * at least a quarter of the most-used player's minutes. Nothing is compared across those lines.
 */
export async function getPercentiles(playerId: number, seasonId: number, position: PositionGroupKey): Promise<PercentileResult | null> {
  const pool = await cached(`peers:${seasonId}:${position}`, 900, async () => {
    const rows = await db.playerSeasonStats.findMany({ where: { seasonId, player: { positionGroup: position }, minutes: { gt: 0 } }, include: { season: { include: { competition: true } } } });
    const byPlayer = new Map<number, StatRow[]>();
    for (const r of rows) byPlayer.set(r.playerId, [...(byPlayer.get(r.playerId) ?? []), r]);
    return {
      competition: rows[0]?.season.competition.name ?? "",
      season: rows[0]?.season.label ?? "",
      lines: [...byPlayer].map(([id, list]) => ({ id, line: sumRows(list).line })),
    };
  });
  const most = Math.max(0, ...pool.lines.map((l) => l.line.minutes ?? 0));
  const minMinutes = Math.round(most / 4);
  const peers = pool.lines.filter((l) => (l.line.minutes ?? 0) >= minMinutes);
  const me = peers.find((l) => l.id === playerId);
  if (!me || peers.length < 10) return null;
  const lines = peers.map((p) => comparableLine(p.line, position));
  const mine = comparableLine(me.line, position);
  const rows = METRICS.flatMap((m): Percentile[] => {
    const value = mine[m.key];
    const values = lines.map((l) => l[m.key]).filter((v): v is number => v !== undefined);
    // A metric half the peers lack cannot be ranked fairly.
    if (value === undefined || values.length < peers.length / 2) return [];
    return [{ key: m.key, value, percentile: percentileRank(values, value, m.lowerIsBetter) }];
  });
  return { peers: peers.length, minMinutes, competition: pool.competition, season: pool.season, rows };
}

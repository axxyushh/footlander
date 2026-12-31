import { cache } from "react";
import { cached } from "../cache";
import { db } from "../db";

export function listCompetitions() {
  return cached("competitions", 900, async () => {
    const rows = await db.competition.findMany({
      include: { seasons: { orderBy: { startYear: "desc" }, select: { label: true, isCurrent: true, _count: { select: { fixtures: true } } } } },
      orderBy: [{ tier: "asc" }, { name: "asc" }],
    });
    return rows.map(({ seasons, ...c }) => {
      const filled = seasons.filter((s) => s._count.fixtures > 0);
      return { ...c, seasonCount: filled.length, latest: filled[0]?.label ?? null, earliest: filled.at(-1)?.label ?? null };
    });
  });
}
export type CompetitionListItem = Awaited<ReturnType<typeof listCompetitions>>[number];

export const getCompetition = cache(async (slug: string) => {
  const c = await db.competition.findUnique({
    where: { slug },
    include: { seasons: { where: { fixtures: { some: {} } }, orderBy: [{ startYear: "desc" }, { label: "desc" }] } },
  });
  return c;
});

export interface Leader {
  id: number;
  slug: string;
  name: string;
  nationalityCode: string | null;
  team: string;
  value: number;
  appearances: number;
}

const COLUMNS = { goals: "goals", assists: "assists" } as const;

/** One row per player, so someone who changed clubs mid-season is counted once. */
export function seasonLeaders(seasonId: number, metric: keyof typeof COLUMNS, take = 10): Promise<Leader[]> {
  return cached(`leaders:${seasonId}:${metric}:${take}`, 300, () =>
    metric === "goals"
      ? db.$queryRaw<Leader[]>`
          SELECT p.id, p.slug, p."fullName" AS name, p."nationalityCode", (array_agg(t.name ORDER BY s.appearances DESC))[1] AS team, sum(s.goals)::int AS value, sum(s.appearances)::int AS appearances
          FROM "PlayerSeasonStats" s JOIN "Player" p ON p.id = s."playerId" JOIN "Team" t ON t.id = s."teamId" WHERE s."seasonId" = ${seasonId}
          GROUP BY p.id HAVING sum(s.goals) > 0 ORDER BY value DESC, appearances, name LIMIT ${take}`
      : db.$queryRaw<Leader[]>`
          SELECT p.id, p.slug, p."fullName" AS name, p."nationalityCode", (array_agg(t.name ORDER BY s.appearances DESC))[1] AS team, sum(s.assists)::int AS value, sum(s.appearances)::int AS appearances
          FROM "PlayerSeasonStats" s JOIN "Player" p ON p.id = s."playerId" JOIN "Team" t ON t.id = s."teamId" WHERE s."seasonId" = ${seasonId}
          GROUP BY p.id HAVING sum(s.assists) > 0 ORDER BY value DESC, appearances, name LIMIT ${take}`,
  );
}

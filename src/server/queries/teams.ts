import { cache } from "react";
import { z } from "zod";
import { cached } from "../cache";
import { db, Prisma } from "../db";
import { nameMatches } from "./players";

export const teamFilters = z.object({
  q: z.string().trim().max(80).optional(),
  kind: z.enum(["CLUB", "NATIONAL"]).optional().catch(undefined),
  gender: z.enum(["MEN", "WOMEN"]).optional().catch(undefined),
  competition: z.string().max(80).optional(),
  page: z.coerce.number().int().min(1).max(2_000).default(1).catch(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(40).catch(40),
});
export type TeamFilters = z.infer<typeof teamFilters>;

export interface TeamListItem {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  kind: string;
  gender: string;
  country: string | null;
  countryCode: string | null;
  colour: string | null;
  altColour: string | null;
  badgeUrl: string | null;
  isDemo: boolean;
  matches: number;
  total: number;
}

export function searchTeams(f: TeamFilters): Promise<TeamListItem[]> {
  return cached(`teams:${JSON.stringify(f)}`, 600, () => {
    const where = [Prisma.sql`TRUE`];
    if (f.q) where.push(nameMatches(Prisma.sql`t."searchName"`, f.q));
    if (f.kind) where.push(Prisma.sql`t.kind = ${f.kind}::"TeamKind"`);
    if (f.gender) where.push(Prisma.sql`t.gender = ${f.gender}::"Gender"`);
    if (f.competition) {
      where.push(Prisma.sql`t.id IN (SELECT ts."teamId" FROM "TeamSeason" ts JOIN "Season" s ON s.id = ts."seasonId" JOIN "Competition" c ON c.id = s."competitionId" WHERE c.slug = ${f.competition} AND s."isCurrent")`);
    }
    return db.$queryRaw<TeamListItem[]>`
      SELECT t.id, t.slug, t.name, t."shortName", t.kind::text, t.gender::text, t.country, t."countryCode", t.colour, t."altColour", t."badgeUrl", t."isDemo", coalesce(m.n, 0)::int AS matches, count(*) OVER ()::int AS total
      FROM "Team" t LEFT JOIN (
        SELECT id, count(*) AS n FROM (SELECT "homeTeamId" AS id FROM "Fixture" UNION ALL SELECT "awayTeamId" FROM "Fixture") x GROUP BY 1) m ON m.id = t.id
      WHERE ${Prisma.join(where, " AND ")} ORDER BY matches DESC, t.name LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`;
  });
}

export const getTeam = cache(async (slug: string) => db.team.findUnique({ where: { slug }, include: { achievements: { orderBy: { year: "desc" } }, profile: true } }));

/** The year in the club's article, or the one our match data gives. */
export const foundedIn = (t: { foundedYear: number | null; profile: { founded: string | null } | null }) => /\b(1[89]|20)\d\d\b/.exec(t.profile?.founded ?? "")?.[0] ?? (t.foundedYear ? String(t.foundedYear) : null);

export const getTeamSeasons = cache(async (teamId: number) =>
  db.teamSeason.findMany({ where: { teamId }, include: { season: { include: { competition: true } } }, orderBy: [{ season: { startYear: "desc" } }, { played: "desc" }] }),
);

/** Present squad, or for national teams the players most recently picked. */
export async function getSquad(teamId: number, kind: string) {
  return db.player.findMany({
    where: kind === "NATIONAL" ? { matchStats: { some: { teamId, fixture: { kickoffAt: { gte: new Date(Date.now() - 400 * 86_400_000) }, isReplay: false } } } } : { currentTeamId: teamId },
    select: { id: true, slug: true, fullName: true, shortName: true, photoUrl: true, positionGroup: true, primaryPosition: true, shirtNumber: true, birthDate: true, nationality: true, nationalityCode: true, currentTeam: { select: { name: true, slug: true } } },
    orderBy: [{ positionGroup: "asc" }, { shirtNumber: "asc" }],
  });
}
export type SquadPlayer = Awaited<ReturnType<typeof getSquad>>[number];

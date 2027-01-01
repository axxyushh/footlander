import { fold } from "@/lib/text";
import type { Suggestion } from "@/components/layout/global-search";
import { cached } from "../cache";
import { db, Prisma } from "../db";
import { nameMatches } from "./players";

/** Prefix matches first, then players with more recorded appearances. */
export function suggest(q: string, only?: "player" | "club", limit = 8): Promise<Suggestion[]> {
  const key = fold(q);
  return cached(`suggest:${only ?? "all"}:${key}:${limit}`, 600, async () => {
    const players = only === "club" ? [] : await db.$queryRaw<{ id: number; slug: string; name: string; code: string | null; nationality: string | null; team: string | null; gender: string }[]>`
      WITH hit AS (SELECT p.* FROM "Player" p WHERE ${nameMatches(Prisma.sql`p."searchName"`, q)} LIMIT 400)
      SELECT p.id, p.slug, p."fullName" AS name, p."nationalityCode" AS code, p.nationality, t.name AS team, p.gender::text AS gender
      FROM hit p LEFT JOIN "Team" t ON t.id = p."currentTeamId"
      LEFT JOIN LATERAL (SELECT sum(appearances) AS apps, max("startYear") AS last FROM "PlayerSeasonStats" s WHERE s."playerId" = p.id) s ON TRUE
      ORDER BY (p."searchName" = ${key}) DESC, (p."searchName" LIKE ${`${key}%`} OR p."searchName" LIKE ${`% ${key}%`}) DESC, s.apps DESC NULLS LAST, p.id
      LIMIT ${limit}`;
    const people = players.map((p): Suggestion => ({ kind: "Player", id: p.id, slug: p.slug, name: p.name, countryCode: p.code, detail: [p.team ?? p.nationality ?? "Player", p.gender === "WOMEN" ? "women's football" : null].filter(Boolean).join(", ") }));
    if (only === "player") return people;
    const teams = await db.$queryRaw<{ id: number; slug: string; name: string; code: string | null; country: string | null; kind: string }[]>`
      SELECT t.id, t.slug, t.name, t."countryCode" AS code, t.country, t.kind::text AS kind FROM "Team" t WHERE ${nameMatches(Prisma.sql`t."searchName"`, q)} ${only === "club" ? Prisma.sql`AND t.kind = 'CLUB'` : Prisma.empty}
      ORDER BY (t."searchName" LIKE ${`${key}%`}) DESC, (SELECT count(*) FROM "TeamSeason" s WHERE s."teamId" = t.id) DESC LIMIT ${only === "club" ? limit : 4}`;
    const competitions = only === "club" ? [] : (await db.competition.findMany()).filter((c) => fold(c.name).includes(key)).slice(0, 2);
    return [
      ...competitions.map((c): Suggestion => ({ kind: "Competition", id: c.id, slug: c.slug, name: c.name, countryCode: c.countryCode, detail: "Competition" })),
      ...teams.map((t): Suggestion => ({ kind: "Team", id: t.id, slug: t.slug, name: t.name, countryCode: t.code, detail: t.kind === "NATIONAL" ? "National team" : `Club, ${t.country ?? "unknown country"}` })),
      ...people,
    ].slice(0, 12);
  });
}

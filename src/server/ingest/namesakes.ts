import type { Prisma } from "@/generated/prisma/client";
import { slugify } from "@/lib/text";
import { db } from "../db";
import { logger } from "../logger";

/** Nobody has played at this level outside these ages. Goalkeepers last longer. */
const YOUNGEST = 15;
const OLDEST = 43;
const OLDEST_KEEPER = 46;
/** Years without a match that end a spell, and the age from which a new one is doubtful. */
const BREAK = 4;
const LATE = 36;

/** Season start years that cannot belong to someone born on this day. */
export function impossibleYears(birthDate: string, goalkeeper: boolean, years: number[]): number[] {
  const born = Number(birthDate.slice(0, 4));
  const sorted = [...years].sort((a, b) => a - b);
  const limit = born + (goalkeeper ? OLDEST_KEEPER : OLDEST);
  let from = sorted.find((y) => y >= limit);
  // A late spell that runs on into the impossible years, after a long break or at a great age, is the namesake's from its start.
  if (from !== undefined) {
    let start = from;
    for (let i = sorted.indexOf(from) - 1; i >= 0 && start - sorted[i]! < BREAK; i--) start = sorted[i]!;
    if (start - born >= LATE) from = start;
  }
  return sorted.filter((y) => y - born < YOUNGEST || (from !== undefined && y >= from));
}

/**
 * Sources sometimes give one player the birth date, or the early matches, of a namesake. Where the
 * date rules seasons out, the record is two people. The one who played last keeps the page and the
 * link to the source. The other gets a record of their own. The birth date goes with the seasons it fits.
 */
export async function separateNamesakes(): Promise<number> {
  const rows = await db.$queryRaw<{ id: number; birthDate: string; keeper: boolean; years: number[] }[]>`
    SELECT p.id, to_char(p."birthDate", 'YYYY-MM-DD') AS "birthDate", coalesce(p."positionGroup" = 'GOALKEEPER', false) AS keeper, array_agg(DISTINCT s."startYear") AS years
    FROM "Player" p JOIN "PlayerSeasonStats" s ON s."playerId" = p.id
    WHERE p."birthDate" IS NOT NULL AND NOT p."isDemo" GROUP BY p.id`;
  let separated = 0;
  for (const r of rows) {
    const wrong = new Set(impossibleYears(r.birthDate, r.keeper, r.years));
    if (wrong.size === 0) continue;
    const last = Math.max(...r.years);
    const datedIsOther = wrong.has(last);
    const moving = r.years.filter((y) => wrong.has(y) !== datedIsOther);
    await db.$transaction((tx) => split(tx, r.id, moving, datedIsOther), { timeout: 60_000 });
    separated++;
  }
  if (separated) logger.info({ separated }, "namesakes separated");
  return separated;
}

async function split(tx: Prisma.TransactionClient, id: number, years: number[], datedIsOther: boolean): Promise<void> {
  const p = await tx.player.findUniqueOrThrow({ where: { id } });
  const own = { birthDate: p.birthDate, wikipediaUrl: p.wikipediaUrl, photoUrl: p.photoUrl, photoPage: p.photoPage, photoCredit: p.photoCredit, photoLicence: p.photoLicence, heightCm: p.heightCm, weightKg: p.weightKg };
  // The World Cup archive knows its players by birth date, so its link follows the date.
  const archive = datedIsOther ? await tx.externalMapping.count({ where: { entityType: "PLAYER", internalId: id, providerKey: "fjelstul" } }) : 0;
  if (years.length || archive) {
    const base = `${slugify(p.fullName)}-${datedIsOther ? p.birthDate!.getUTCFullYear() : Math.min(...years)}`;
    let slug = base;
    for (let n = 2; await tx.player.count({ where: { slug } }); n++) slug = `${base}-${n}`;
    const other = await tx.player.create({
      data: {
        slug, fullName: p.fullName, shortName: p.shortName, searchName: p.searchName, gender: p.gender, nationality: p.nationality, nationalityCode: p.nationalityCode,
        positionGroup: p.positionGroup, sourceKey: p.sourceKey, ...(datedIsOther ? own : {}),
      },
      select: { id: true },
    });
    const to = other.id;
    if (archive) await tx.externalMapping.updateMany({ where: { entityType: "PLAYER", internalId: id, providerKey: "fjelstul" }, data: { internalId: to } });
    const season = { season: { startYear: { in: years } } };
    const fixture = { fixture: season };
    await tx.playerSeasonStats.updateMany({ where: { playerId: id, startYear: { in: years } }, data: { playerId: to } });
    await tx.playerFantasySeason.updateMany({ where: { playerId: id, ...season }, data: { playerId: to } });
    await tx.playerMatchStats.updateMany({ where: { playerId: id, ...fixture }, data: { playerId: to } });
    await tx.matchEvent.updateMany({ where: { playerId: id, ...fixture }, data: { playerId: to } });
    await tx.matchEvent.updateMany({ where: { relatedPlayerId: id, ...fixture }, data: { relatedPlayerId: to } });
    await tx.matchAction.updateMany({ where: { playerId: id, ...fixture }, data: { playerId: to } });
    await tx.matchAction.updateMany({ where: { recipientId: id, ...fixture }, data: { recipientId: to } });
    await tx.goal.updateMany({ where: { scorerId: id, ...fixture }, data: { scorerId: to } });
    await tx.goal.updateMany({ where: { assisterId: id, ...fixture }, data: { assisterId: to } });
    await tx.achievement.updateMany({ where: { playerId: id, year: { in: years } }, data: { playerId: to } });
  }
  if (datedIsOther) {
    await tx.player.update({ where: { id }, data: Object.fromEntries(Object.keys(own).map((k) => [k, null])) });
    await tx.playerCareer.deleteMany({ where: { playerId: id } });
    await rejoin(tx, id, p.fullName, p.nationality);
  }
}

/** With the wrong date gone, the World Cup archive's record of the same player, kept apart by it until now, can join. */
async function rejoin(tx: Prisma.TransactionClient, id: number, fullName: string, nationality: string | null): Promise<void> {
  if (!nationality) return;
  const me = await tx.player.findUniqueOrThrow({ where: { id }, select: { positionGroup: true, seasonStats: { select: { startYear: true } } } });
  const years = me.seasonStats.map((s) => s.startYear);
  const twins = (await tx.player.findMany({ where: { id: { not: id }, fullName, nationality, isDemo: false, sourceKey: "fjelstul", birthDate: { not: null } }, include: { seasonStats: true } })).filter(
    (t) => t.seasonStats.length > 0 && t.seasonStats.every((s) => s.startYear >= Math.min(...years) && s.startYear <= Math.max(...years)) && impossibleYears(t.birthDate!.toISOString(), me.positionGroup === "GOALKEEPER", years).length === 0,
  );
  const [twin] = twins;
  if (!twin || twins.length > 1) return;
  const from = twin.id;
  // Where both have a row for the same team and season, or the same match, it is the same football counted twice.
  await tx.$executeRaw`DELETE FROM "PlayerSeasonStats" a USING "PlayerSeasonStats" b WHERE a."playerId" = ${from} AND b."playerId" = ${id} AND a."teamId" = b."teamId" AND a."seasonId" = b."seasonId"`;
  await tx.$executeRaw`DELETE FROM "PlayerMatchStats" a USING "PlayerMatchStats" b WHERE a."playerId" = ${from} AND b."playerId" = ${id} AND a."fixtureId" = b."fixtureId"`;
  await tx.$executeRaw`DELETE FROM "PlayerFantasySeason" a USING "PlayerFantasySeason" b WHERE a."playerId" = ${from} AND b."playerId" = ${id} AND a."seasonId" = b."seasonId"`;
  await tx.playerSeasonStats.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.playerMatchStats.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.playerFantasySeason.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.goal.updateMany({ where: { scorerId: from }, data: { scorerId: id } });
  await tx.goal.updateMany({ where: { assisterId: from }, data: { assisterId: id } });
  await tx.matchEvent.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.matchEvent.updateMany({ where: { relatedPlayerId: from }, data: { relatedPlayerId: id } });
  await tx.matchAction.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.matchAction.updateMany({ where: { recipientId: from }, data: { recipientId: id } });
  await tx.achievement.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.externalMapping.updateMany({ where: { entityType: "PLAYER", internalId: from }, data: { internalId: id } });
  await tx.fantasyPick.updateMany({ where: { playerId: from }, data: { playerId: id } });
  await tx.$executeRaw`DELETE FROM "WatchlistItem" a USING "WatchlistItem" b WHERE a."entityType" = 'PLAYER' AND b."entityType" = 'PLAYER' AND a."watchlistId" = b."watchlistId" AND a."entityId" = ${from} AND b."entityId" = ${id}`;
  await tx.watchlistItem.updateMany({ where: { entityType: "PLAYER", entityId: from }, data: { entityId: id } });
  await tx.player.delete({ where: { id: from } });
  await tx.player.update({ where: { id }, data: { birthDate: twin.birthDate, wikipediaUrl: twin.wikipediaUrl, photoUrl: twin.photoUrl, photoPage: twin.photoPage, photoCredit: twin.photoCredit, photoLicence: twin.photoLicence } });
}

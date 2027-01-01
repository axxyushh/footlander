import type { EntityType } from "@/generated/prisma/client";
import { notFound } from "../api/errors";
import { db } from "../db";
import { listFixtures } from "./fixtures";
import { playerCards } from "./players";

export async function defaultWatchlist(userId: string) {
  return (
    (await db.watchlist.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } })) ??
    db.watchlist.upsert({ where: { userId_name: { userId, name: "My watchlist" } }, create: { userId, name: "My watchlist" }, update: {} })
  );
}

const EXISTS: Record<string, (id: number) => Promise<number>> = {
  PLAYER: (id) => db.player.count({ where: { id } }),
  TEAM: (id) => db.team.count({ where: { id } }),
  COMPETITION: (id) => db.competition.count({ where: { id } }),
  FIXTURE: (id) => db.fixture.count({ where: { id } }),
};

export async function watch(userId: string, entityType: EntityType, entityId: number) {
  if (!(await EXISTS[entityType]?.(entityId))) throw notFound("That item was");
  const { id: watchlistId } = await defaultWatchlist(userId);
  return db.watchlistItem.upsert({ where: { watchlistId_entityType_entityId: { watchlistId, entityType, entityId } }, create: { watchlistId, entityType, entityId }, update: {} });
}

export async function unwatch(userId: string, entityType: EntityType, entityId: number) {
  await db.watchlistItem.deleteMany({ where: { entityType, entityId, watchlist: { userId } } });
}

/** Null when the match is not watched, otherwise whether emails are on for it. */
export async function emailsFor(userId: string | undefined, fixtureId: number): Promise<boolean | null> {
  if (!userId) return null;
  return (await db.watchlistItem.findFirst({ where: { entityType: "FIXTURE", entityId: fixtureId, watchlist: { userId } }, select: { emailUpdates: true } }))?.emailUpdates ?? null;
}

export async function setEmails(userId: string, entityType: EntityType, entityId: number, emailUpdates: boolean, timeZone?: string) {
  const { count } = await db.watchlistItem.updateMany({ where: { entityType, entityId, watchlist: { userId } }, data: { emailUpdates } });
  if (!count) throw notFound("That item is not on your watchlist, so it was");
  // Emails are written on the server, which cannot see the reader's clock.
  if (timeZone) await db.user.update({ where: { id: userId }, data: { timeZone } });
}

/** Which of these the viewer already watches. */
export async function watched(userId: string | undefined, entityType: EntityType, ids: number[]): Promise<Set<number>> {
  if (!userId || ids.length === 0) return new Set();
  return new Set((await db.watchlistItem.findMany({ where: { entityType, entityId: { in: ids }, watchlist: { userId } }, select: { entityId: true } })).map((r) => r.entityId));
}

export async function getWatchlist(userId: string) {
  const items = await db.watchlistItem.findMany({ where: { watchlist: { userId } }, orderBy: { createdAt: "desc" } });
  const ids = (t: EntityType) => items.filter((i) => i.entityType === t).map((i) => i.entityId);
  const teamIds = ids("TEAM");
  const [players, teams, competitions, fixtures, upcoming] = await Promise.all([
    playerCards(ids("PLAYER")),
    db.team.findMany({ where: { id: { in: teamIds } }, orderBy: { name: "asc" } }),
    db.competition.findMany({ where: { id: { in: ids("COMPETITION") } }, orderBy: { name: "asc" } }),
    listFixtures({ id: { in: ids("FIXTURE") } }, { order: "desc" }),
    teamIds.length ? listFixtures({ isReplay: false, status: "SCHEDULED", kickoffAt: { gte: new Date() }, OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }] }, { take: 8 }) : [],
  ]);
  return { players, teams, competitions, fixtures, upcoming, count: items.length };
}

import { randomBytes } from "node:crypto";
import { cache } from "react";
import { badRequest, conflict, forbidden, notFound } from "../api/errors";
import { db } from "../db";
import { lineupProblems, squadProblems, SQUAD_SIZE } from "./rules";
import { ensurePicks } from "./scoring";

export const getGame = cache(async (slug?: string) =>
  db.fantasyGame.findFirst({ where: slug ? { slug } : {}, include: { season: { include: { competition: true } }, gameweeks: { orderBy: { number: "asc" } } }, orderBy: [{ isDemo: "asc" }, { season: { startYear: "desc" } }, { id: "asc" }] }),
);
export type Game = NonNullable<Awaited<ReturnType<typeof getGame>>>;

/** The next gameweek still open for changes. */
export const openGameweek = (game: Game, now = new Date()) => [...game.gameweeks].sort((a, b) => a.deadline.getTime() - b.deadline.getTime()).find((g) => g.deadline > now) ?? null;

export interface PickInput {
  playerId: number;
  isStarter: boolean;
  benchOrder: number | null;
}

export interface LineupInput {
  picks: PickInput[];
  captainId: number;
  viceId: number;
}

async function validated(gameId: number, budget: number, input: LineupInput) {
  if (input.picks.length !== SQUAD_SIZE) throw badRequest(`Pick ${SQUAD_SIZE} players.`);
  const players = await db.fantasyPlayer.findMany({ where: { gameId, playerId: { in: input.picks.map((p) => p.playerId) } } });
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const squad = input.picks.map((p) => {
    const player = byId.get(p.playerId);
    if (!player) throw badRequest("One of those players is not in this game.");
    return { ...p, ...player };
  });
  const starters = squad.filter((p) => p.isStarter);
  const problems = [...squadProblems(squad, budget), ...lineupProblems(starters.map((p) => p.position))];
  if (input.captainId === input.viceId) problems.push("Choose a different vice-captain.");
  if (![input.captainId, input.viceId].every((id) => starters.some((s) => s.playerId === id))) problems.push("Your captain and vice-captain must be in the starting eleven.");
  if (problems.length) throw badRequest(problems[0]!, problems.map((message) => ({ field: "picks", message })));
  const bench = squad.filter((p) => !p.isStarter).sort((a, b) => (a.benchOrder ?? 9) - (b.benchOrder ?? 9));
  return squad.map((p) => ({ ...p, benchOrder: p.isStarter ? null : bench.indexOf(p) + 1, isCaptain: p.playerId === input.captainId, isVice: p.playerId === input.viceId }));
}

export async function createTeam(userId: string, gameId: number, name: string, input: LineupInput) {
  const game = await db.fantasyGame.findUnique({ where: { id: gameId }, include: { gameweeks: true } });
  if (!game) throw notFound("Fantasy game");
  const gw = openGameweek(game as Game);
  if (!gw) throw conflict("This season has finished, so no new teams can join.");
  if (await db.fantasyTeam.findUnique({ where: { gameId_userId: { gameId, userId } } })) throw conflict("You already have a team in this game.");
  const squad = await validated(gameId, game.budget, input);
  const cost = squad.reduce((s, p) => s + p.price, 0);
  return db.fantasyTeam.create({
    data: {
      gameId, userId, name, bank: Math.round((game.budget - cost) * 10) / 10,
      picks: { create: squad.map((p) => ({ gameweekId: gw.id, playerId: p.playerId, isStarter: p.isStarter, benchOrder: p.benchOrder, isCaptain: p.isCaptain, isVice: p.isVice, buyPrice: p.price })) },
    },
  });
}

/** Saves line-up, captaincy and transfers for the open gameweek, all or nothing. */
export async function updateTeam(userId: string, teamId: string, input: LineupInput) {
  const team = await db.fantasyTeam.findUnique({ where: { id: teamId }, include: { game: { include: { gameweeks: true } } } });
  if (!team) throw notFound("Fantasy team");
  if (team.userId !== userId) throw forbidden("This is someone else's team.");
  const gw = openGameweek(team.game as Game);
  if (!gw) throw conflict("The season has finished, so teams are locked.");
  const squad = await validated(team.gameId, team.game.budget, input);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "FantasyTeam" WHERE id = ${teamId} FOR UPDATE`;
    await ensurePicks(teamId, gw.id, tx);
    const before = await tx.fantasyPick.findMany({ where: { teamId, gameweekId: gw.id } });
    const out = before.filter((b) => !squad.some((s) => s.playerId === b.playerId));
    const into = squad.filter((s) => !before.some((b) => b.playerId === s.playerId));
    await tx.fantasyPick.deleteMany({ where: { teamId, gameweekId: gw.id } });
    await tx.fantasyPick.createMany({ data: squad.map((p) => ({ teamId, gameweekId: gw.id, playerId: p.playerId, isStarter: p.isStarter, benchOrder: p.benchOrder, isCaptain: p.isCaptain, isVice: p.isVice, buyPrice: before.find((b) => b.playerId === p.playerId)?.buyPrice ?? p.price })) });
    // Before a team's first deadline the squad is still being built, so changes are free.
    const started = await tx.fantasyPick.count({ where: { teamId, gameweek: { deadline: { lte: new Date() } } } });
    if (started > 0) await tx.fantasyTransfer.createMany({ data: into.map((p, i) => ({ teamId, gameweekId: gw.id, inId: p.playerId, outId: out[i]!.playerId })) });
    const cost = squad.reduce((s, p) => s + p.price, 0);
    await tx.fantasyTeam.update({ where: { id: teamId }, data: { bank: Math.round((team.game.budget - cost) * 10) / 10 } });
    return { gameweek: gw.number, transfers: started > 0 ? into.length : 0 };
  });
}

export async function getMyTeam(userId: string, gameId: number) {
  const team = await db.fantasyTeam.findUnique({ where: { gameId_userId: { gameId, userId } }, include: { scores: { include: { gameweek: true }, orderBy: { gameweek: { number: "asc" } } } } });
  if (!team) return null;
  const latest = await db.fantasyPick.findFirst({ where: { teamId: team.id }, orderBy: { gameweek: { number: "desc" } } });
  const picks = latest ? await db.fantasyPick.findMany({ where: { teamId: team.id, gameweekId: latest.gameweekId } }) : [];
  return { ...team, picks };
}

export async function createLeague(userId: string, gameId: number, name: string, isPublic: boolean) {
  const team = await db.fantasyTeam.findUnique({ where: { gameId_userId: { gameId, userId } } });
  if (!team) throw conflict("Create your team first, then start a league.");
  if ((await db.fantasyLeague.count({ where: { ownerId: userId, gameId } })) >= 10) throw conflict("You can run up to ten leagues.");
  return db.fantasyLeague.create({ data: { gameId, ownerId: userId, name, isPublic, joinCode: randomBytes(5).toString("hex").toUpperCase(), members: { create: { teamId: team.id } } } });
}

export async function joinLeague(userId: string, input: { code?: string; leagueId?: string }) {
  const league = await db.fantasyLeague.findFirst({ where: input.code ? { joinCode: input.code.trim().toUpperCase() } : { id: input.leagueId, isPublic: true } });
  if (!league) throw notFound(input.code ? "A league with that code was" : "League");
  const team = await db.fantasyTeam.findUnique({ where: { gameId_userId: { gameId: league.gameId, userId } } });
  if (!team) throw conflict("Create your team first, then join a league.");
  await db.fantasyLeagueMember.upsert({ where: { leagueId_teamId: { leagueId: league.id, teamId: team.id } }, create: { leagueId: league.id, teamId: team.id }, update: {} });
  return { id: league.id, name: league.name };
}

export interface TableEntry {
  teamId: string;
  team: string;
  manager: string;
  handle: string;
  total: number;
  week: number;
  rank: number;
}

/** Season table, or one gameweek's table when `gameweekId` is given. */
export async function leaderboard(gameId: number, options: { leagueId?: string; gameweekId?: number; take?: number } = {}): Promise<TableEntry[]> {
  const latest = await db.fantasyGameweek.findFirst({ where: { gameId, scores: { some: {} } }, orderBy: { number: "desc" } });
  const week = options.gameweekId ?? latest?.id ?? 0;
  return db.$queryRaw<TableEntry[]>`
    SELECT t.id AS "teamId", t.name AS team, u."displayName" AS manager, u.handle,
      coalesce(sum(s.points), 0)::int AS total, coalesce(sum(s.points) FILTER (WHERE s."gameweekId" = ${week}), 0)::int AS week,
      rank() OVER (ORDER BY coalesce(${options.gameweekId ? 1 : 0} * sum(s.points) FILTER (WHERE s."gameweekId" = ${week}), 0) DESC, coalesce(${options.gameweekId ? 0 : 1} * sum(s.points), 0) DESC)::int AS rank
    FROM "FantasyTeam" t JOIN "User" u ON u.id = t."userId" LEFT JOIN "FantasyTeamScore" s ON s."teamId" = t.id
    WHERE t."gameId" = ${gameId} AND (${options.leagueId ?? null}::text IS NULL OR t.id IN (SELECT "teamId" FROM "FantasyLeagueMember" WHERE "leagueId" = ${options.leagueId ?? null}))
    GROUP BY t.id, u.id ORDER BY rank, t."createdAt" LIMIT ${options.take ?? 50}`;
}

import type { PositionGroup, Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { rulesSchema, scoreLine, teamTotal, type ScoreEntry, type VerifiedLine } from "./rules";

export interface LedgerRow {
  playerId: number;
  rule: string;
  revision: number;
  quantity: number;
  points: number;
}

/**
 * The rows needed to bring the ledger to `target`. Re-running with unchanged input returns
 * nothing. A provider correction becomes a new revision holding only the difference.
 */
export function ledgerDelta(existing: LedgerRow[], target: Map<number, ScoreEntry[]>): LedgerRow[] {
  const have = new Map<string, { quantity: number; points: number; revision: number; playerId: number; rule: string }>();
  for (const r of existing) {
    const key = `${r.playerId}:${r.rule}`;
    const h = have.get(key) ?? { quantity: 0, points: 0, revision: -1, playerId: r.playerId, rule: r.rule };
    h.quantity += r.quantity;
    h.points += r.points;
    h.revision = Math.max(h.revision, r.revision);
    have.set(key, h);
  }
  const out: LedgerRow[] = [];
  const wanted = new Set<string>();
  for (const [playerId, entries] of target) {
    for (const e of entries) {
      const key = `${playerId}:${e.rule}`;
      wanted.add(key);
      const h = have.get(key);
      if (!h) out.push({ playerId, ...e, revision: 0 });
      else if (h.points !== e.points || h.quantity !== e.quantity) out.push({ playerId, rule: e.rule, revision: h.revision + 1, quantity: e.quantity - h.quantity, points: e.points - h.points });
    }
  }
  for (const [key, h] of have) {
    if (!wanted.has(key) && (h.points !== 0 || h.quantity !== 0)) out.push({ playerId: h.playerId, rule: h.rule, revision: h.revision + 1, quantity: -h.quantity, points: -h.points });
  }
  return out;
}

/** Goals conceded while a player was on the pitch, from the match events. */
function concededWhileOn(goals: { minute: number | null; against: number }[], teamId: number, on: number, off: number | null, final: number): number {
  const timed = goals.filter((g) => g.against === teamId);
  if (timed.length !== final || timed.some((g) => g.minute === null)) return final;
  return timed.filter((g) => g.minute! > on && g.minute! <= (off ?? 999)).length;
}

const SCORED = { playerStats: true, events: { where: { voidedAt: null } } } as const;
type Scored = Prisma.FixtureGetPayload<{ include: typeof SCORED }>;

/** What each player did in a match, for the scoring rules. Works on a match still being played. */
function verifiedLines(fixture: Scored, positions: Map<number, PositionGroup>): Map<number, VerifiedLine> {
  const home = fixture.homeTeamId;
  const other = (id: number | null) => (id === home ? fixture.awayTeamId : home);
  const goals = fixture.events.filter((e) => ["GOAL", "PENALTY_GOAL", "OWN_GOAL"].includes(e.type)).map((e) => ({ minute: e.minute, against: e.type === "OWN_GOAL" ? e.teamId! : other(e.teamId) }));
  const out = new Map<number, VerifiedLine>();
  for (const p of fixture.playerStats) {
    const position = positions.get(p.playerId);
    if (!position) continue;
    const final = (p.teamId === home ? fixture.awayGoals : fixture.homeGoals) ?? 0;
    const count = (types: string[]) => fixture.events.filter((e) => e.playerId === p.playerId && types.includes(e.type)).length;
    out.set(p.playerId, {
      position,
      minutes: p.minutes ?? 0,
      goals: p.goals,
      assists: p.assists ?? 0,
      saves: Number((p.metrics as Record<string, number>).saves ?? 0),
      conceded: concededWhileOn(goals, p.teamId, p.minuteOn ?? 0, p.minuteOff, final),
      yellowCards: p.yellowCards ?? 0,
      redCards: p.redCards ?? 0,
      ownGoals: count(["OWN_GOAL"]),
      penaltiesMissed: count(["PENALTY_MISSED"]),
    });
  }
  return out;
}

const gamePositions = async (gameId: number, playerIds: number[]) => new Map((await db.fantasyPlayer.findMany({ where: { gameId, playerId: { in: playerIds } } })).map((p) => [p.playerId, p.position]));

/** Points so far in the matches being played now. Never stored: the ledger is written once a match ends. */
export async function livePoints(game: { id: number; seasonId: number; rules: unknown }, matchday: number): Promise<Map<number, { points: number; entries: ScoreEntry[]; fixtureId: number }>> {
  const fixtures = await db.fixture.findMany({ where: { seasonId: game.seasonId, matchday, isReplay: false, status: { in: ["LIVE", "HALF_TIME"] }, statsSource: { not: null } }, include: SCORED });
  const rules = rulesSchema.parse(game.rules);
  const out = new Map<number, { points: number; entries: ScoreEntry[]; fixtureId: number }>();
  for (const f of fixtures) {
    for (const [playerId, line] of verifiedLines(f, await gamePositions(game.id, f.playerStats.map((p) => p.playerId)))) {
      const entries = scoreLine(line, rules);
      if (entries.length) out.set(playerId, { entries, fixtureId: f.id, points: entries.reduce((s, e) => s + e.points, 0) });
    }
  }
  return out;
}

/**
 * Scores past league seasons under the standard rules, from the same match records. Only seasons
 * whose matches hold line-ups can be scored, so older ones show goals and appearances instead.
 */
export async function buildHistory(competitionSlugs: string[]): Promise<number> {
  const seasons = await db.season.findMany({ where: { competition: { slug: { in: competitionSlugs } }, fixtures: { some: { statsSource: { not: null }, status: "FINISHED" } } }, select: { id: true, startYear: true, isCurrent: true } });
  const rules = rulesSchema.parse({});
  let rows = 0;
  for (const season of seasons) {
    if (!season.isCurrent && (await db.playerFantasySeason.count({ where: { seasonId: season.id } }))) continue;
    const fixtures = await db.fixture.findMany({ where: { seasonId: season.id, isReplay: false, status: "FINISHED", statsSource: { not: null } }, orderBy: { kickoffAt: "asc" }, include: SCORED });
    const ids = [...new Set(fixtures.flatMap((f) => f.playerStats.map((p) => p.playerId)))];
    const positions = new Map((await db.player.findMany({ where: { id: { in: ids }, positionGroup: { not: null } }, select: { id: true, positionGroup: true } })).map((p) => [p.id, p.positionGroup!]));
    const totals = new Map<number, { position: PositionGroup; points: number; matches: number; minutes: number; goals: number; assists: number; cleanSheets: number; history: number[] }>();
    for (const f of fixtures) {
      for (const [playerId, line] of verifiedLines(f, positions)) {
        const entries = scoreLine(line, rules);
        if (line.minutes <= 0) continue;
        const t = totals.get(playerId) ?? { position: line.position, points: 0, matches: 0, minutes: 0, goals: 0, assists: 0, cleanSheets: 0, history: [] };
        const points = entries.reduce((s, e) => s + e.points, 0);
        t.points += points;
        t.matches += 1;
        t.minutes += line.minutes;
        t.goals += line.goals;
        t.assists += line.assists;
        t.cleanSheets += line.minutes >= 60 && line.conceded === 0 ? 1 : 0;
        t.history.push(points);
        totals.set(playerId, t);
      }
    }
    const data = [...totals].map(([playerId, t]) => ({ playerId, seasonId: season.id, startYear: season.startYear, ...t, bestPoints: Math.max(...t.history) }));
    await db.$transaction(async (tx) => {
      await tx.playerFantasySeason.deleteMany({ where: { seasonId: season.id } });
      for (let i = 0; i < data.length; i += 1_000) await tx.playerFantasySeason.createMany({ data: data.slice(i, i + 1_000) });
    }, { timeout: 120_000 });
    rows += data.length;
  }
  return rows;
}

/** Scores one finished match into the ledger. Safe to run any number of times. */
export async function scoreFixture(fixtureId: number): Promise<number> {
  const fixture = await db.fixture.findUnique({
    where: { id: fixtureId },
    include: { ...SCORED, season: { include: { fantasyGames: { include: { gameweeks: true } } } } },
  });
  if (!fixture || fixture.status !== "FINISHED" || fixture.isReplay || !fixture.statsSource) return 0;
  let written = 0;
  for (const game of fixture.season.fantasyGames) {
    const gameweek = game.gameweeks.find((g) => g.number === fixture.matchday);
    if (!gameweek) continue;
    const rules = rulesSchema.parse(game.rules);
    const target = new Map<number, ScoreEntry[]>();
    for (const [playerId, line] of verifiedLines(fixture, await gamePositions(game.id, fixture.playerStats.map((p) => p.playerId)))) {
      const entries = scoreLine(line, rules);
      if (entries.length) target.set(playerId, entries);
    }
    written += await db.$transaction(async (tx) => {
      // One scorer per match and gameweek at a time, so two workers cannot compute the same delta.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${gameweek.id}::int, ${fixtureId}::int)`;
      const existing = await tx.fantasyPoint.findMany({ where: { gameweekId: gameweek.id, fixtureId } });
      const delta = ledgerDelta(existing, target);
      if (delta.length) await tx.fantasyPoint.createMany({ data: delta.map((d) => ({ ...d, gameweekId: gameweek.id, fixtureId })) });
      return delta.length;
    });
  }
  return written;
}

type Tx = Prisma.TransactionClient;

/** Copies last week's squad forward for managers who made no change. */
export async function ensurePicks(teamId: string, gameweekId: number, tx: Tx = db): Promise<boolean> {
  if (await tx.fantasyPick.count({ where: { teamId, gameweekId } })) return true;
  const gw = await tx.fantasyGameweek.findUniqueOrThrow({ where: { id: gameweekId } });
  const previous = await tx.fantasyPick.findFirst({ where: { teamId, gameweek: { gameId: gw.gameId, number: { lt: gw.number } } }, orderBy: { gameweek: { number: "desc" } } });
  if (!previous) return false;
  const picks = await tx.fantasyPick.findMany({ where: { teamId, gameweekId: previous.gameweekId } });
  await tx.fantasyPick.createMany({ data: picks.map((p) => ({ ...p, gameweekId })), skipDuplicates: true });
  return true;
}

/** Recomputes every team's total for a gameweek from the ledger. */
export async function scoreGameweek(gameweekId: number): Promise<number> {
  const gameweek = await db.fantasyGameweek.findUniqueOrThrow({ where: { id: gameweekId }, include: { game: true } });
  if (gameweek.deadline > new Date()) return 0;
  const rules = rulesSchema.parse(gameweek.game.rules);
  const ledger = await db.fantasyPoint.findMany({ where: { gameweekId } });
  const points = new Map<number, number>();
  const minutes = new Map<number, number>();
  for (const r of ledger) {
    points.set(r.playerId, (points.get(r.playerId) ?? 0) + r.points);
    if (r.rule === "appearance") minutes.set(r.playerId, (minutes.get(r.playerId) ?? 0) + r.quantity);
  }
  const played = new Set([...minutes].filter(([, n]) => n > 0).map(([id]) => id));
  const teams = await db.fantasyTeam.findMany({ where: { gameId: gameweek.gameId, createdAt: { lte: gameweek.deadline } } });
  for (const team of teams) {
    if (!(await ensurePicks(team.id, gameweekId))) continue;
    const picks = await db.fantasyPick.findMany({ where: { teamId: team.id, gameweekId } });
    const positions = new Map((await db.fantasyPlayer.findMany({ where: { gameId: gameweek.gameId, playerId: { in: picks.map((p) => p.playerId) } } })).map((p) => [p.playerId, p.position]));
    const total = teamTotal(picks.map((p) => ({ ...p, position: positions.get(p.playerId)! })), points, played);
    const transfers = await db.fantasyTransfer.count({ where: { teamId: team.id, gameweekId } });
    const transferHit = Math.max(0, transfers - rules.freeTransfers) * rules.extraTransfer;
    const data = { points: total.points + transferHit, transferHit };
    await db.fantasyTeamScore.upsert({ where: { teamId_gameweekId: { teamId: team.id, gameweekId } }, create: { teamId: team.id, gameweekId, ...data }, update: data });
  }
  return teams.length;
}

/** Scores every finished match of every started gameweek that has a game. */
export async function scoreEverything(): Promise<{ ledgerRows: number; teams: number }> {
  let ledgerRows = 0;
  let teams = 0;
  for (const gw of await db.fantasyGameweek.findMany({ where: { deadline: { lte: new Date() } }, include: { game: true }, orderBy: { deadline: "asc" } })) {
    const fixtures = await db.fixture.findMany({ where: { seasonId: gw.game.seasonId, matchday: gw.number, status: "FINISHED", isReplay: false, statsSource: { not: null } }, select: { id: true } });
    let changed = 0;
    for (const f of fixtures) changed += await scoreFixture(f.id);
    ledgerRows += changed;
    teams += await scoreGameweek(gw.id);
  }
  return { ledgerRows, teams };
}

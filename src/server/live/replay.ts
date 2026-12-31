import { db } from "../db";
import type { LiveEvent, LivePlayer, LiveSnapshot } from "./types";

type Source = NonNullable<Awaited<ReturnType<typeof loadSource>>>;

async function loadSource(fixtureId: number) {
  return db.fixture.findUnique({
    where: { id: fixtureId },
    include: { events: { where: { voidedAt: null }, orderBy: { sequence: "asc" } }, playerStats: true, teamStats: true, actions: { select: { type: true, minute: true, teamId: true, playerId: true, success: true, outcome: true, xg: true } } },
  });
}

const GOALS = ["GOAL", "PENALTY_GOAL", "OWN_GOAL"];
const effective = (e: { minute: number | null; addedMinute: number | null }) => e.minute ?? 0;

/**
 * What a live provider would have reported at `clock` minutes into a finished match. Uses only
 * recorded events and coordinates. Totals without timestamps (fouls, corners) are left out.
 */
export function snapshotAt(source: Source, replayId: number, clock: number, observedAt: Date): LiveSnapshot {
  const last = Math.max(90, ...source.events.map(effective));
  const finished = clock > last;
  const events: LiveEvent[] = source.events
    .filter((e) => effective(e) <= clock)
    .map((e) => ({ key: `replay:${e.dedupeKey}`, type: e.type, minute: e.minute, addedMinute: e.addedMinute, teamId: e.teamId, playerId: e.playerId, relatedPlayerId: e.relatedPlayerId, detail: e.detail }));
  const count = (list: LiveEvent[], types: string[], pick: (e: LiveEvent) => boolean) => list.filter((e) => types.includes(e.type) && pick(e)).length;
  const goalsFor = (team: number, rival: number) => count(events, ["GOAL", "PENALTY_GOAL"], (e) => e.teamId === team) + count(events, ["OWN_GOAL"], (e) => e.teamId === rival);
  const acts = source.actions.filter((a) => a.minute <= clock);
  const hasPasses = source.actions.some((a) => a.type === "PASS");
  const metrics = (mine: typeof acts): Record<string, number> => {
    if (source.actions.length === 0) return {};
    const shots = mine.filter((a) => a.type === "SHOT");
    const passes = mine.filter((a) => a.type === "PASS");
    return {
      shots: shots.length,
      shotsOnTarget: shots.filter((a) => a.success || /^(goal|saved)/i.test(a.outcome ?? "")).length,
      xg: Math.round(shots.reduce((s, a) => s + (a.xg ?? 0), 0) * 100) / 100,
      ...(hasPasses ? { passes: passes.length, passesCompleted: passes.filter((a) => a.success).length, tackles: mine.filter((a) => a.type === "TACKLE").length, interceptions: mine.filter((a) => a.type === "INTERCEPTION").length } : {}),
    };
  };
  const players = source.playerStats.map((p): LivePlayer => {
    const on = p.minuteOn !== null && p.minuteOn <= clock ? p.minuteOn : null;
    const off = p.minuteOff !== null && p.minuteOff <= clock ? p.minuteOff : null;
    const mine = (e: LiveEvent) => e.playerId === p.playerId;
    return {
      playerId: p.playerId, teamId: p.teamId, started: p.started, shirtNumber: p.shirtNumber, position: p.position, gridSlot: p.gridSlot, minuteOn: on, minuteOff: off,
      minutes: on === null ? null : Math.max(0, Math.min(off ?? clock, last) - on),
      goals: count(events, ["GOAL", "PENALTY_GOAL"], mine),
      assists: count(events, ["GOAL"], (e) => e.relatedPlayerId === p.playerId),
      yellowCards: count(events, ["YELLOW_CARD"], mine),
      redCards: count(events, ["RED_CARD", "SECOND_YELLOW"], mine),
      metrics: metrics(acts.filter((a) => a.playerId === p.playerId)),
    };
  });
  const shown = Math.min(clock, last);
  return {
    fixtureId: replayId, observedAt, status: finished ? "FINISHED" : clock === 45 ? "HALF_TIME" : "LIVE", period: finished ? "Full-time" : shown > 90 ? "Extra time" : shown > 45 ? "Second half" : "First half",
    minute: shown, addedMinute: null, homeGoals: goalsFor(source.homeTeamId, source.awayTeamId), awayGoals: goalsFor(source.awayTeamId, source.homeTeamId),
    homePens: finished ? source.homePens : null, awayPens: finished ? source.awayPens : null, events, players,
    teamStats: [source.homeTeamId, source.awayTeamId].map((teamId) => ({ teamId, formation: source.teamStats.find((t) => t.teamId === teamId)?.formation ?? null, metrics: metrics(acts.filter((a) => a.teamId === teamId)) })),
  };
}

/** Creates the replay's own fixture row, which every total, table and archive ignores. */
export async function startReplay(sourceId: number): Promise<number> {
  const s = await db.fixture.findUnique({ where: { id: sourceId } });
  if (!s || s.status !== "FINISHED" || s.isReplay) throw new Error("Only a finished, real match can be replayed.");
  await db.fixture.deleteMany({ where: { isReplay: true, replayOfId: sourceId } });
  const { id } = await db.fixture.create({
    data: { competitionId: s.competitionId, seasonId: s.seasonId, stage: s.stage, groupName: s.groupName, matchday: null, kickoffAt: new Date(), status: "SCHEDULED", homeTeamId: s.homeTeamId, awayTeamId: s.awayTeamId, venue: s.venue, isReplay: true, replayOfId: s.id, isDemo: s.isDemo, sourceKey: s.sourceKey },
  });
  return id;
}

export async function replaySnapshot(replayId: number, clock: number): Promise<LiveSnapshot | null> {
  const replay = await db.fixture.findUnique({ where: { id: replayId } });
  const source = replay?.replayOfId ? await loadSource(replay.replayOfId) : null;
  return source ? snapshotAt(source, replayId, clock, new Date()) : null;
}

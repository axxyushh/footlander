import type { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { logger } from "../logger";
import { fullTimeEmail, kickoffEmail } from "../notifications/match-email";
import { announce, type Target } from "../notifications/notify";
import { getFixture, toLiveState } from "../queries/fixtures";
import { scoreFixture } from "../fantasy/scoring";
import { publishState } from "./bus";
import { judge, planEvents, runningScores } from "./reconcile";
import type { LiveEvent, LiveSnapshot } from "./types";

export interface ApplyResult {
  verdict: "apply" | "stale" | "finished" | "missing";
  created: number;
  updated: number;
  voided: number;
}

const NONE = { created: 0, updated: 0, voided: 0 };

/** Stores one snapshot and tells everyone who needs to know. Safe to call twice with the same data. */
export async function applySnapshot(snapshot: LiveSnapshot, sourceKey: string): Promise<ApplyResult> {
  const outcome = await db.$transaction(
    async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "Fixture" WHERE id = ${snapshot.fixtureId} FOR UPDATE`;
      if (!locked) return { verdict: "missing" as const, ...NONE };
      const before = await tx.fixture.findUniqueOrThrow({ where: { id: snapshot.fixtureId }, include: { events: true } });
      const verdict = judge(before, snapshot);
      if (verdict !== "apply") return { verdict, ...NONE };
      // A score-only provider must not blank out a match that a fuller source has already finished.
      if (!snapshot.events && before.status === "FINISHED") return { verdict: "finished" as const, ...NONE };
      const plan = planEvents(
        snapshot.events ? before.events.map((e) => ({ ...e, voided: e.voidedAt !== null })) : [],
        snapshot.events ?? [],
      );
      const position = new Map(plan.order.map((key, i) => [key, i + 1]));
      const byKey = new Map((snapshot.events ?? []).map((e) => [e.key, e]));
      const scores = runningScores(plan.order.map((k) => byKey.get(k)!), before.homeTeamId);
      const fields = ({ key, ...e }: LiveEvent) => ({ ...e, sequence: position.get(key)!, homeScore: scores.get(key)?.home ?? null, awayScore: scores.get(key)?.away ?? null });
      if (plan.create.length) {
        await tx.matchEvent.createMany({ data: plan.create.map((e) => ({ ...fields(e), dedupeKey: e.key, fixtureId: before.id, sourceKey })), skipDuplicates: true });
      }
      const renumber = before.events.filter((e) => position.has(e.dedupeKey) && (e.sequence !== position.get(e.dedupeKey) || plan.update.some((u) => u.key === e.dedupeKey)));
      for (const e of renumber) {
        await tx.matchEvent.update({ where: { id: e.id }, data: { ...fields(byKey.get(e.dedupeKey)!), voidedAt: null } });
      }
      if (plan.voidKeys.length) await tx.matchEvent.updateMany({ where: { fixtureId: before.id, dedupeKey: { in: plan.voidKeys } }, data: { voidedAt: snapshot.observedAt } });

      for (const t of snapshot.teamStats ?? []) {
        const data = { formation: t.formation ?? undefined, metrics: t.metrics, sourceKey };
        await tx.fixtureTeamStats.upsert({ where: { fixtureId_teamId: { fixtureId: before.id, teamId: t.teamId } }, create: { fixtureId: before.id, teamId: t.teamId, ...data }, update: data });
      }
      if (snapshot.players?.length) {
        await tx.playerMatchStats.deleteMany({ where: { fixtureId: before.id } });
        await tx.playerMatchStats.createMany({ data: snapshot.players.map((p) => ({ ...p, onBench: !p.started, fixtureId: before.id, sourceKey })), skipDuplicates: true });
      }
      await tx.fixture.update({
        where: { id: before.id },
        data: {
          status: snapshot.status, period: snapshot.period, minute: snapshot.minute, addedMinute: snapshot.addedMinute, homeGoals: snapshot.homeGoals, awayGoals: snapshot.awayGoals,
          homePens: snapshot.homePens, awayPens: snapshot.awayPens, lastSyncedAt: snapshot.observedAt, ...(snapshot.events ? { eventsSource: sourceKey } : {}), ...(snapshot.players?.length ? { statsSource: sourceKey } : {}),
        },
      });
      return { verdict, created: plan.create.length, updated: plan.update.length, voided: plan.voidKeys.length, before, fresh: plan.create, scoreOnly: !snapshot.events };
    },
    { timeout: 20_000 },
  );
  if (!("before" in outcome) || !outcome.before) {
    logger.debug({ fixtureId: snapshot.fixtureId, verdict: outcome.verdict }, "snapshot ignored");
    return outcome;
  }
  const { before, fresh, scoreOnly, ...result } = outcome;
  const fixture = await getFixture(snapshot.fixtureId);
  if (fixture) {
    await publishState(toLiveState(fixture));
    // Follow-up work must not lose the update that is already stored and published.
    await followUp(fixture, before.status, fresh, scoreOnly).catch((err: unknown) => logger.error({ err, fixtureId: before.id }, "live follow-up failed"));
  }
  return result;
}

async function followUp(fixture: NonNullable<Awaited<ReturnType<typeof getFixture>>>, previous: string, fresh: LiveEvent[], scoreOnly: boolean): Promise<void> {
  const href = `/matches/${fixture.id}`;
  const score = `${fixture.homeTeam.name} ${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0} ${fixture.awayTeam.name}`;
  // Results caught up long after the event are stored, but telling people then would only confuse them.
  const recent = fixture.isReplay || Date.now() - fixture.kickoffAt.getTime() < 12 * 3_600_000;
  const prefix = fixture.isReplay ? "Replay: " : fixture.isDemo ? "Demo: " : "";
  // A replay only reaches people who chose to follow that replay.
  const everyone: Target[] = fixture.isReplay
    ? [{ entityType: "FIXTURE", entityId: fixture.id }]
    : [{ entityType: "FIXTURE", entityId: fixture.id }, { entityType: "TEAM", entityId: fixture.homeTeamId }, { entityType: "TEAM", entityId: fixture.awayTeamId }, { entityType: "COMPETITION", entityId: fixture.competitionId }];
  if (recent && previous === "SCHEDULED" && fixture.status === "LIVE") {
    await announce({ type: "KICKOFF", dedupeKey: `kickoff:${fixture.id}`, title: `${prefix}Kick-off`, body: `${fixture.homeTeam.name} v ${fixture.awayTeam.name} is under way.`, href, email: kickoffEmail(fixture, true) }, everyone);
  }
  for (const e of fresh) {
    const goal = ["GOAL", "PENALTY_GOAL", "OWN_GOAL"].includes(e.type);
    const red = ["RED_CARD", "SECOND_YELLOW"].includes(e.type);
    if (!goal && !red) continue;
    const row = fixture.events.find((x) => x.dedupeKey === e.key);
    const who = row?.player?.shortName ?? (goal ? "Goal" : "Red card");
    const targets = [...everyone, ...(e.playerId && !fixture.isReplay ? [{ entityType: "PLAYER" as const, entityId: e.playerId }] : [])];
    await announce(
      { type: goal ? "GOAL" : "RED_CARD", dedupeKey: `event:${fixture.id}:${e.key}`, title: `${prefix}${goal ? "Goal" : "Red card"}: ${who}`, body: `${score}${e.minute ? `, ${e.minute}'` : ""}`, href },
      targets,
    );
  }
  if (recent && fixture.status === "FINISHED" && previous !== "FINISHED") {
    await announce({ type: "FULL_TIME", dedupeKey: `fulltime:${fixture.id}`, title: `${prefix}Full-time`, body: score, href, email: fullTimeEmail(fixture) }, everyone);
  }
  if (fixture.status === "FINISHED" && !fixture.isReplay) {
    // Without events there are no scorers to copy, and replacing the archive would empty it.
    if (!scoreOnly) await archiveGoals(fixture);
    await scoreFixture(fixture.id);
    await announceMilestones(fixture);
  }
}

/** Every fiftieth recorded goal, told to people who watch the player. */
async function announceMilestones(fixture: NonNullable<Awaited<ReturnType<typeof getFixture>>>): Promise<void> {
  const today = await db.goal.groupBy({ by: ["scorerId"], where: { fixtureId: fixture.id, isOwnGoal: false, scorerId: { not: null } }, _count: true });
  for (const { scorerId, _count: scored } of today) {
    const total = await db.goal.count({ where: { scorerId, isOwnGoal: false } });
    const mark = Math.floor(total / 50) * 50;
    if (mark === 0 || total - scored >= mark) continue;
    const player = await db.player.findUniqueOrThrow({ where: { id: scorerId! } });
    await announce({ type: "MILESTONE", dedupeKey: `milestone:${player.id}:goals:${mark}`, title: `${player.shortName} reaches ${mark} goals`, body: "Counted across every competition Footlander holds.", href: `/players/${player.slug}` }, [{ entityType: "PLAYER", entityId: player.id }]);
  }
}

/** Copies a finished match's goals into the archive. */
async function archiveGoals(fixture: NonNullable<Awaited<ReturnType<typeof getFixture>>>): Promise<void> {
  const goals = fixture.events.filter((e) => ["GOAL", "PENALTY_GOAL", "OWN_GOAL"].includes(e.type));
  const data: Prisma.GoalCreateManyInput[] = goals.map((e) => {
    const own = e.type === "OWN_GOAL";
    const rival = e.teamId === fixture.homeTeamId ? fixture.awayTeamId : fixture.homeTeamId;
    return {
      fixtureId: fixture.id, dedupeKey: e.dedupeKey, competitionId: fixture.competitionId, seasonId: fixture.seasonId, teamId: own ? rival : e.teamId!, scorerId: e.playerId, scorerName: e.player?.fullName ?? "Unknown",
      assisterId: own ? null : e.relatedPlayerId, minute: e.minute, addedMinute: e.addedMinute, type: own ? "Own goal" : e.type === "PENALTY_GOAL" ? "Penalty" : "Not recorded", isOwnGoal: own, homeScore: e.homeScore, awayScore: e.awayScore, scoredOn: fixture.kickoffAt, sourceKey: e.sourceKey,
    };
  });
  await db.$transaction([db.goal.deleteMany({ where: { fixtureId: fixture.id } }), db.goal.createMany({ data, skipDuplicates: true })]);
}

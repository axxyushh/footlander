import { z } from "zod";
import { cached } from "../cache";
import { db, Prisma } from "../db";
import { nameMatches } from "./players";

export const GOAL_TYPES = ["Open play", "Penalty", "Header", "Free kick", "From a corner", "Volley", "Own goal"] as const;

export const goalFilters = z.object({
  q: z.string().trim().max(80).optional(),
  player: z.coerce.number().int().positive().optional().catch(undefined),
  team: z.string().max(120).optional(),
  competition: z.string().max(80).optional(),
  season: z.coerce.number().int().min(1900).max(2100).optional().catch(undefined),
  country: z.string().regex(/^[a-z-]{2,7}$/).optional().catch(undefined),
  type: z.enum(GOAL_TYPES).optional().catch(undefined),
  gender: z.enum(["MEN", "WOMEN"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(400).default(1).catch(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(30).catch(30),
});
export type GoalFilters = z.infer<typeof goalFilters>;

export const goalInclude = {
  scorer: { select: { id: true, slug: true, fullName: true, nationalityCode: true } },
  assister: { select: { id: true, slug: true, fullName: true } },
  team: { select: { id: true, slug: true, name: true, shortName: true, colour: true, altColour: true, badgeUrl: true, kind: true, countryCode: true } },
  competition: { select: { slug: true, name: true } },
  season: { select: { label: true } },
  fixture: { select: { id: true, homeGoals: true, awayGoals: true, homePens: true, awayPens: true, stage: true, matchday: true, venue: true, isDemo: true, homeTeam: { select: { id: true, name: true, shortName: true } }, awayTeam: { select: { id: true, name: true, shortName: true } } } },
} satisfies Prisma.GoalInclude;
export type GoalRow = Prisma.GoalGetPayload<{ include: typeof goalInclude }>;

const COUNT_CAP = 50_000;

export async function searchGoals(f: GoalFilters): Promise<{ goals: GoalRow[]; total: number; capped: boolean }> {
  const where: Prisma.GoalWhereInput = {
    ...(f.player ? { scorerId: f.player } : {}),
    ...(f.team ? { team: { slug: f.team } } : {}),
    ...(f.type ? { type: f.type } : {}),
    ...(f.country ? { scorer: { nationalityCode: f.country } } : {}),
    ...(f.competition || f.gender ? { competition: { ...(f.competition ? { slug: f.competition } : {}), ...(f.gender ? { gender: f.gender } : {}) } } : {}),
    ...(f.season ? { season: { startYear: f.season } } : {}),
  };
  if (f.q) {
    const ids = await db.$queryRaw<{ id: number }[]>`SELECT p.id FROM "Player" p WHERE ${nameMatches(Prisma.sql`p."searchName"`, f.q)} LIMIT 500`;
    where.OR = [{ scorerId: { in: ids.map((r) => r.id) } }, { scorerId: null, scorerName: { contains: f.q, mode: "insensitive" } }];
  }
  const { page, pageSize, ...filterKey } = f;
  const [goals, total] = await Promise.all([
    db.goal.findMany({ where, include: goalInclude, orderBy: [{ scoredOn: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize }),
    // Counting stops at the cap: nobody pages past it, and an exact count of a big table is slow.
    cached(`goal-count:${JSON.stringify(filterKey)}`, 900, async () => (Object.keys(where).length === 0 ? db.goal.count() : (await db.goal.findMany({ where, select: { id: true }, take: COUNT_CAP + 1 })).length)),
  ]);
  return { goals, total, capped: Object.keys(where).length > 0 && total > COUNT_CAP };
}

export const getGoal = (id: number) => db.goal.findUnique({ where: { id }, include: { ...goalInclude, fixture: { include: { homeTeam: true, awayTeam: true, competition: true } } } });

/**
 * The possession that led to a goal, when the match has pass coordinates: every pass, carry and
 * the shot itself, in order.
 */
export async function goalBuildUp(fixtureId: number, teamId: number, minute: number | null, scorerId: number | null) {
  if (minute === null || scorerId === null) return [];
  const shot = await db.matchAction.findFirst({
    where: { fixtureId, teamId, playerId: scorerId, type: "SHOT", success: true, minute: { gte: minute - 1, lte: minute + 15 }, possession: { not: null } },
    orderBy: { sequence: "asc" },
  });
  if (!shot) return [];
  const steps = await db.matchAction.findMany({
    where: { fixtureId, teamId, possession: shot.possession, sequence: { lte: shot.sequence }, type: { in: ["PASS", "CARRY", "SHOT"] } },
    include: { player: { select: { shortName: true, slug: true } } },
    orderBy: { sequence: "asc" },
  });
  return steps.map(({ id: _id, player, ...s }) => ({ ...s, player: player?.shortName ?? null }));
}
export type BuildUpStep = Awaited<ReturnType<typeof goalBuildUp>>[number];

import { z } from "zod";
import type { PositionGroup } from "@/generated/prisma/client";

const perPosition = z.object({ GOALKEEPER: z.number(), DEFENDER: z.number(), MIDFIELDER: z.number(), FORWARD: z.number() });

/** Every number here can be overridden per game through FantasyGame.rules. */
export const rulesSchema = z.object({
  appearance: z.number().default(1),
  sixtyMinutes: z.number().default(1),
  goal: perPosition.default({ GOALKEEPER: 6, DEFENDER: 6, MIDFIELDER: 5, FORWARD: 4 }),
  assist: z.number().default(3),
  cleanSheet: perPosition.default({ GOALKEEPER: 4, DEFENDER: 4, MIDFIELDER: 1, FORWARD: 0 }),
  threeSaves: z.number().default(1),
  twoConceded: perPosition.default({ GOALKEEPER: -1, DEFENDER: -1, MIDFIELDER: 0, FORWARD: 0 }),
  yellowCard: z.number().default(-1),
  redCard: z.number().default(-3),
  ownGoal: z.number().default(-2),
  penaltyMissed: z.number().default(-2),
  extraTransfer: z.number().default(-4),
  freeTransfers: z.number().int().default(1),
});
export type Rules = z.infer<typeof rulesSchema>;

export const SQUAD: Record<PositionGroup, number> = { GOALKEEPER: 2, DEFENDER: 5, MIDFIELDER: 5, FORWARD: 3 };
export const SQUAD_SIZE = 15;
export const MAX_PER_CLUB = 3;
const LINEUP_MIN: Record<PositionGroup, number> = { GOALKEEPER: 1, DEFENDER: 3, MIDFIELDER: 2, FORWARD: 1 };
const LINEUP_MAX: Record<PositionGroup, number> = { GOALKEEPER: 1, DEFENDER: 5, MIDFIELDER: 5, FORWARD: 3 };

export interface VerifiedLine {
  position: PositionGroup;
  minutes: number;
  goals: number;
  assists: number;
  saves: number;
  /** Goals the team conceded while the player was on the pitch. */
  conceded: number;
  yellowCards: number;
  redCards: number;
  ownGoals: number;
  penaltiesMissed: number;
}

export interface ScoreEntry {
  rule: string;
  quantity: number;
  points: number;
}

/** Points for one player in one finished match. Pure, so the same input always scores the same. */
export function scoreLine(l: VerifiedLine, rules: Rules): ScoreEntry[] {
  if (l.minutes <= 0 && l.redCards === 0 && l.yellowCards === 0) return [];
  const out: ScoreEntry[] = [];
  const add = (rule: string, quantity: number, each: number) => {
    if (quantity > 0 && each !== 0) out.push({ rule, quantity, points: quantity * each });
  };
  const full = l.minutes >= 60;
  add("appearance", l.minutes > 0 ? 1 : 0, rules.appearance);
  add("sixtyMinutes", full ? 1 : 0, rules.sixtyMinutes);
  add("goal", l.goals, rules.goal[l.position]);
  add("assist", l.assists, rules.assist);
  add("cleanSheet", full && l.conceded === 0 ? 1 : 0, rules.cleanSheet[l.position]);
  add("threeSaves", l.position === "GOALKEEPER" ? Math.floor(l.saves / 3) : 0, rules.threeSaves);
  add("twoConceded", Math.floor(l.conceded / 2), rules.twoConceded[l.position]);
  // A sending-off replaces the booking that came with it.
  add("yellowCard", l.redCards > 0 ? 0 : l.yellowCards, rules.yellowCard);
  add("redCard", l.redCards, rules.redCard);
  add("ownGoal", l.ownGoals, rules.ownGoal);
  add("penaltyMissed", l.penaltiesMissed, rules.penaltyMissed);
  return out;
}

export interface SquadPlayer {
  playerId: number;
  position: PositionGroup;
  teamId: number;
  price: number;
}

export function squadProblems(squad: SquadPlayer[], budget: number): string[] {
  const problems: string[] = [];
  if (new Set(squad.map((p) => p.playerId)).size !== squad.length) problems.push("A player appears twice.");
  for (const [position, need] of Object.entries(SQUAD) as [PositionGroup, number][]) {
    const have = squad.filter((p) => p.position === position).length;
    if (have !== need) problems.push(`Pick ${need} ${position.toLowerCase()}s. You have ${have}.`);
  }
  const clubs = new Map<number, number>();
  for (const p of squad) clubs.set(p.teamId, (clubs.get(p.teamId) ?? 0) + 1);
  if ([...clubs.values()].some((n) => n > MAX_PER_CLUB)) problems.push(`Pick at most ${MAX_PER_CLUB} players from one club.`);
  const cost = squad.reduce((s, p) => s + p.price, 0);
  if (cost > budget + 1e-6) problems.push(`Your squad costs ${cost.toFixed(1)}m, which is over the ${budget.toFixed(1)}m budget.`);
  return problems;
}

export function lineupProblems(starters: PositionGroup[]): string[] {
  if (starters.length !== 11) return [`Start 11 players. You have ${starters.length}.`];
  return (Object.keys(SQUAD) as PositionGroup[]).flatMap((p) => {
    const n = starters.filter((x) => x === p).length;
    if (n < LINEUP_MIN[p]) return [`Start at least ${LINEUP_MIN[p]} ${p.toLowerCase()}${LINEUP_MIN[p] === 1 ? "" : "s"}.`];
    if (n > LINEUP_MAX[p]) return [`Start at most ${LINEUP_MAX[p]} ${p.toLowerCase()}${LINEUP_MAX[p] === 1 ? "" : "s"}.`];
    return [];
  });
}

export interface TeamPick {
  playerId: number;
  position: PositionGroup;
  isStarter: boolean;
  benchOrder: number | null;
  isCaptain: boolean;
  isVice: boolean;
}

/**
 * A gameweek total. Starters who did not play are replaced by the bench in order, as long as the
 * formation stays legal. The vice-captain doubles only if the captain did not play.
 */
export function teamTotal(picks: TeamPick[], points: Map<number, number>, played: Set<number>): { points: number; counted: number[] } {
  const lineup = picks.filter((p) => p.isStarter);
  const bench = picks.filter((p) => !p.isStarter).sort((a, b) => (a.benchOrder ?? 9) - (b.benchOrder ?? 9));
  for (const out of lineup.filter((p) => !played.has(p.playerId))) {
    const sub = bench.find((b) => played.has(b.playerId) && lineupProblems(lineup.map((p) => (p === out ? b.position : p.position))).length === 0);
    if (!sub) continue;
    lineup[lineup.indexOf(out)] = sub;
    bench.splice(bench.indexOf(sub), 1);
  }
  const captain = picks.find((p) => p.isCaptain);
  const vice = picks.find((p) => p.isVice);
  const doubled = captain && played.has(captain.playerId) ? captain.playerId : vice && played.has(vice.playerId) ? vice.playerId : null;
  const total = lineup.reduce((s, p) => s + (points.get(p.playerId) ?? 0) * (p.playerId === doubled ? 2 : 1), 0);
  return { points: total, counted: lineup.map((p) => p.playerId) };
}

/**
 * Opening price in millions, from per-match output over the seasons given. Deterministic and
 * public: 4.0 floor, 13.5 ceiling, steps of 0.1. Few minutes pull a price toward the floor.
 */
export function priceFor(position: PositionGroup, t: { appearances: number; minutes: number; goals: number; assists: number; cleanSheets: number }): number {
  const base: Record<PositionGroup, number> = { GOALKEEPER: 4, DEFENDER: 4, MIDFIELDER: 4.5, FORWARD: 4.8 };
  if (t.minutes <= 0) return base[position];
  const nineties = t.minutes / 90;
  const rules = rulesSchema.parse({});
  const attack = (t.goals * rules.goal[position] + t.assists * rules.assist) / nineties;
  const defence = position === "GOALKEEPER" ? (t.cleanSheets * 4) / nineties : 0;
  const trust = Math.min(1, t.minutes / 1800);
  const price = base[position] + trust * (0.8 + attack * 1.75 + defence * 0.8);
  return Math.round(Math.min(13.5, Math.max(4, price)) * 10) / 10;
}

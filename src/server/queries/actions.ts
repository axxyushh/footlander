import type { ActionType } from "@/generated/prisma/client";
import { db, type Prisma } from "../db";
import { fixtureScope, type Scope } from "./players";

export interface PitchAction {
  type: ActionType;
  minute: number;
  x: number;
  y: number;
  endX: number | null;
  endY: number | null;
  success: boolean | null;
  outcome: string | null;
  detail: string | null;
  xg: number | null;
  playerId: number | null;
  recipientId: number | null;
  teamId: number;
}

const FIELDS = { type: true, minute: true, x: true, y: true, endX: true, endY: true, success: true, outcome: true, detail: true, xg: true, playerId: true, recipientId: true, teamId: true } as const;
const LIMIT = 6_000;

/** Real event coordinates for one player. `matches` says how many matches they cover. */
export async function getPlayerActions(playerId: number, scope: Scope): Promise<{ actions: PitchAction[]; matches: number; truncated: boolean }> {
  const where: Prisma.MatchActionWhereInput = { playerId, fixture: fixtureScope(scope), ...(scope.team ? { team: { slug: scope.team } } : {}) };
  const [actions, matches] = await Promise.all([
    db.matchAction.findMany({ where, select: FIELDS, orderBy: { id: "desc" }, take: LIMIT + 1 }),
    db.matchAction.findMany({ where, distinct: ["fixtureId"], select: { fixtureId: true } }),
  ]);
  return { actions: actions.slice(0, LIMIT), matches: matches.length, truncated: actions.length > LIMIT };
}

export async function getFixtureActions(fixtureId: number, types?: ActionType[]): Promise<PitchAction[]> {
  return db.matchAction.findMany({ where: { fixtureId, ...(types ? { type: { in: types } } : {}) }, select: FIELDS, orderBy: { sequence: "asc" } });
}

export interface NetworkNode {
  playerId: number;
  name: string;
  shirt: number | null;
  x: number;
  y: number;
  passes: number;
}
export interface PassNetwork {
  nodes: NetworkNode[];
  links: { a: number; b: number; count: number }[];
  /** Minute of the team's first substitution, where the network stops. */
  until: number;
}

/**
 * Average positions and completed passes between the starting eleven, up to the first change.
 * After that the shape mixes two different line-ups.
 */
export function buildPassNetwork(actions: PitchAction[], starters: { playerId: number; name: string; shirt: number | null }[], firstChange: number): PassNetwork {
  const ids = new Set(starters.map((s) => s.playerId));
  const sums = new Map<number, { x: number; y: number; n: number; passes: number }>();
  const links = new Map<string, number>();
  for (const a of actions) {
    if (a.minute >= firstChange || !a.playerId || !ids.has(a.playerId)) continue;
    const s = sums.get(a.playerId) ?? { x: 0, y: 0, n: 0, passes: 0 };
    s.x += a.x;
    s.y += a.y;
    s.n += 1;
    if (a.type === "PASS" && a.success && a.recipientId && ids.has(a.recipientId)) {
      s.passes += 1;
      const key = [a.playerId, a.recipientId].sort((p, q) => p - q).join(":");
      links.set(key, (links.get(key) ?? 0) + 1);
    }
    sums.set(a.playerId, s);
  }
  return {
    until: firstChange,
    nodes: starters.flatMap((p) => {
      const s = sums.get(p.playerId);
      return s ? [{ ...p, x: s.x / s.n, y: s.y / s.n, passes: s.passes }] : [];
    }),
    links: [...links].map(([key, count]) => {
      const [a, b] = key.split(":").map(Number) as [number, number];
      return { a, b, count };
    }),
  };
}

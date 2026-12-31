import type { FixtureStatus } from "@/generated/prisma/client";
import type { LiveEvent, LiveSnapshot } from "./types";

export interface StoredEvent {
  dedupeKey: string;
  minute: number | null;
  addedMinute: number | null;
  type: string;
  playerId: number | null;
  relatedPlayerId: number | null;
  teamId: number | null;
  detail: string | null;
  voided: boolean;
}

export interface StoredState {
  status: FixtureStatus;
  lastSyncedAt: Date;
  sourceKey: string;
}

export type Verdict = "apply" | "stale" | "finished";

const FINAL: FixtureStatus[] = ["FINISHED", "CANCELLED"];

/**
 * Older snapshots lose to newer ones, whatever order they arrive in. A finished match only accepts
 * another finished snapshot (a correction), so a late in-play message cannot reopen it.
 */
export function judge(stored: StoredState, snapshot: Pick<LiveSnapshot, "status" | "observedAt">): Verdict {
  if (FINAL.includes(stored.status) && !FINAL.includes(snapshot.status)) return "finished";
  const wasLive = stored.status !== "SCHEDULED" && stored.status !== "POSTPONED";
  if (wasLive && snapshot.observedAt.getTime() <= stored.lastSyncedAt.getTime()) return "stale";
  return "apply";
}

export interface EventPlan {
  create: LiveEvent[];
  update: LiveEvent[];
  /** Present before, missing from a complete newer snapshot: withdrawn by the provider. */
  voidKeys: string[];
  /** Keys in match order, used to renumber `sequence`. */
  order: string[];
}

const sortValue = (e: LiveEvent) => (e.minute ?? 0) * 100 + (e.addedMinute ?? 0);

/** Compares a full event list with what is stored. Duplicates collapse on their key. */
export function planEvents(stored: StoredEvent[], incoming: LiveEvent[]): EventPlan {
  const unique = [...new Map(incoming.map((e) => [e.key, e])).values()].map((e, i) => ({ e, i })).sort((a, b) => sortValue(a.e) - sortValue(b.e) || a.i - b.i).map(({ e }) => e);
  const known = new Map(stored.map((s) => [s.dedupeKey, s]));
  const create: LiveEvent[] = [];
  const update: LiveEvent[] = [];
  for (const e of unique) {
    const s = known.get(e.key);
    if (!s) create.push(e);
    else if (s.voided || (["minute", "addedMinute", "type", "playerId", "relatedPlayerId", "teamId", "detail"] as const).some((k) => s[k] !== e[k])) update.push(e);
  }
  const present = new Set(unique.map((e) => e.key));
  return { create, update, voidKeys: stored.filter((s) => !s.voided && !present.has(s.dedupeKey)).map((s) => s.dedupeKey), order: unique.map((e) => e.key) };
}

/** Score after each goal, worked out from the order of events rather than trusted from a feed. */
export function runningScores(events: LiveEvent[], homeTeamId: number): Map<string, { home: number; away: number }> {
  const out = new Map<string, { home: number; away: number }>();
  let home = 0;
  let away = 0;
  for (const e of events) {
    if (!["GOAL", "PENALTY_GOAL", "OWN_GOAL"].includes(e.type)) continue;
    const forHome = (e.teamId === homeTeamId) !== (e.type === "OWN_GOAL");
    if (forHome) home += 1;
    else away += 1;
    out.set(e.key, { home, away });
  }
  return out;
}

import { describe, expect, it } from "vitest";
import { judge, planEvents, runningScores, type StoredEvent } from "@/server/live/reconcile";
import type { LiveEvent } from "@/server/live/types";
import { eventType, toLiveEvents, toStats } from "@/server/providers/api-football";

const T0 = new Date("2026-01-01T15:00:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const event = (key: string, minute: number, over: Partial<LiveEvent> = {}): LiveEvent => ({ key, type: "GOAL", minute, addedMinute: null, teamId: 1, playerId: 9, relatedPlayerId: null, detail: null, ...over });
const stored = (e: LiveEvent, voided = false): StoredEvent => ({ ...e, dedupeKey: e.key, voided });

describe("snapshot ordering", () => {
  const live = { status: "LIVE" as const, lastSyncedAt: at(60), sourceKey: "x" };
  it("drops a snapshot older than the stored one", () => expect(judge(live, { status: "LIVE", observedAt: at(30) })).toBe("stale"));
  it("drops an exact repeat", () => expect(judge(live, { status: "LIVE", observedAt: at(60) })).toBe("stale"));
  it("does not reopen a finished match", () => expect(judge({ ...live, status: "FINISHED" }, { status: "LIVE", observedAt: at(600) })).toBe("finished"));
  it("lets a finished match be corrected", () => expect(judge({ ...live, status: "FINISHED" }, { status: "FINISHED", observedAt: at(600) })).toBe("apply"));
  it("accepts the first snapshot of a scheduled match whatever the clock says", () => expect(judge({ ...live, status: "SCHEDULED" }, { status: "LIVE", observedAt: at(0) })).toBe("apply"));
});

describe("event planning", () => {
  it("does nothing when the same list arrives again", () => {
    const list = [event("a", 10), event("b", 20)];
    expect(planEvents(list.map((e) => stored(e)), list)).toMatchObject({ create: [], update: [], voidKeys: [] });
  });
  it("collapses a duplicate inside one message", () => expect(planEvents([], [event("a", 10), event("a", 10)]).create).toHaveLength(1));
  it("puts late-arriving events in match order", () => expect(planEvents([stored(event("b", 50))], [event("b", 50), event("a", 12)]).order).toEqual(["a", "b"]));
  it("updates a corrected minute instead of adding a goal", () => {
    const plan = planEvents([stored(event("a", 10))], [event("a", 11)]);
    expect([plan.create.length, plan.update.length]).toEqual([0, 1]);
  });
  it("voids a goal the provider withdraws, and restores it if it returns", () => {
    expect(planEvents([stored(event("a", 10))], []).voidKeys).toEqual(["a"]);
    expect(planEvents([stored(event("a", 10), true)], [event("a", 10)]).update).toHaveLength(1);
  });
  it("credits own goals to the other side", () => {
    const scores = runningScores([event("a", 5), event("b", 9, { type: "OWN_GOAL" })], 1);
    expect(scores.get("b")).toEqual({ home: 1, away: 1 });
  });
});

describe("API-Football adapter", () => {
  const raw = (minute: number, player: number, detail = "Normal Goal") => ({ time: { elapsed: minute, extra: null }, team: { id: 1, name: "A" }, player: { id: player, name: "P" }, assist: { id: null, name: null }, type: "Goal", detail, comments: null });
  const same = (id: number | null) => id;
  it("keeps an event's key when its minute is corrected", () => {
    const [a] = toLiveEvents([raw(44, 9)], same, same);
    const [b] = toLiveEvents([raw(45, 9)], same, same);
    expect(a!.key).toBe(b!.key);
  });
  it("gives a player's second goal its own key", () => {
    const keys = toLiveEvents([raw(10, 9), raw(70, 9)], same, same).map((e) => e.key);
    expect(new Set(keys).size).toBe(2);
  });
  it("reads the documented event types", () => {
    expect(eventType("Goal", "Own Goal")).toBe("OWN_GOAL");
    expect(eventType("Goal", "Missed Penalty")).toBe("PENALTY_MISSED");
    expect(eventType("Card", "Second Yellow card")).toBe("SECOND_YELLOW");
    expect(eventType("subst", "Substitution 1")).toBe("SUBSTITUTION");
    expect(eventType("Something new", "?")).toBeNull();
  });
  it("lists the player coming on first for a substitution", () => {
    const [e] = toLiveEvents([{ ...raw(60, 7), type: "subst", detail: "Substitution 1", assist: { id: 12, name: "On" } }], same, same);
    expect([e!.playerId, e!.relatedPlayerId]).toEqual([12, 7]);
  });
  it("parses percentages and skips empty values", () => {
    expect(toStats([{ type: "Ball Possession", value: "61%" }, { type: "Fouls", value: null }, { type: "Total Shots", value: 7 }])).toEqual({ possession: 61, shots: 7 });
  });
});

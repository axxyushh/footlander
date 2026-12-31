import { describe, expect, it } from "vitest";
import { lineupProblems, priceFor, rulesSchema, scoreLine, squadProblems, teamTotal, type SquadPlayer, type TeamPick, type VerifiedLine } from "@/server/fantasy/rules";
import { ledgerDelta, type LedgerRow } from "@/server/fantasy/scoring";

const rules = rulesSchema.parse({});
const line = (over: Partial<VerifiedLine>): VerifiedLine => ({ position: "MIDFIELDER", minutes: 90, goals: 0, assists: 0, saves: 0, conceded: 1, yellowCards: 0, redCards: 0, ownGoals: 0, penaltiesMissed: 0, ...over });
const total = (l: VerifiedLine, r = rules) => scoreLine(l, r).reduce((s, e) => s + e.points, 0);

describe("scoring", () => {
  it("scores by position", () => {
    expect(total(line({ position: "FORWARD", goals: 2, assists: 1 }))).toBe(2 + 8 + 3);
    expect(total(line({ position: "DEFENDER", goals: 1, conceded: 0 }))).toBe(2 + 6 + 4);
    expect(total(line({ position: "GOALKEEPER", saves: 7, conceded: 2 }))).toBe(2 + 2 - 1);
  });
  it("needs sixty minutes for a clean sheet", () => expect(total(line({ position: "DEFENDER", minutes: 59, conceded: 0 }))).toBe(1));
  it("gives nothing for not playing", () => expect(scoreLine(line({ minutes: 0 }), rules)).toEqual([]));
  it("does not punish a sending-off twice", () => expect(total(line({ yellowCards: 1, redCards: 1 }))).toBe(2 - 3));
  it("uses overridden rules", () => expect(total(line({ assists: 1 }), rulesSchema.parse({ assist: 10 }))).toBe(12));
});

describe("ledger", () => {
  const target = new Map([[7, [{ rule: "goal", quantity: 1, points: 5 }]]]);
  const apply = (rows: LedgerRow[], t: typeof target) => [...rows, ...ledgerDelta(rows, t)];
  it("awards nothing when a match is processed again", () => {
    const once = apply([], target);
    expect(ledgerDelta(once, target)).toEqual([]);
  });
  it("adds only the difference when a goal is reassigned, and can put it back", () => {
    let rows = apply([], target);
    rows = apply(rows, new Map([[8, [{ rule: "goal", quantity: 1, points: 5 }]]]));
    const sum = (id: number) => rows.filter((r) => r.playerId === id).reduce((s, r) => s + r.points, 0);
    expect([sum(7), sum(8)]).toEqual([0, 5]);
    rows = apply(rows, target);
    expect([sum(7), sum(8)]).toEqual([5, 0]);
    expect(new Set(rows.map((r) => `${r.playerId}:${r.rule}:${r.revision}`)).size).toBe(rows.length);
  });
});

describe("squads", () => {
  const squad = (): SquadPlayer[] => (["GOALKEEPER", "GOALKEEPER", ...Array(5).fill("DEFENDER"), ...Array(5).fill("MIDFIELDER"), ...Array(3).fill("FORWARD")] as SquadPlayer["position"][]).map((position, i) => ({ playerId: i, position, teamId: i % 6, price: 6 }));
  it("accepts a legal squad", () => expect(squadProblems(squad(), 100)).toEqual([]));
  it("rejects overspending, crowding and duplicates", () => {
    expect(squadProblems(squad(), 80)[0]).toMatch(/budget/);
    expect(squadProblems(squad().map((p) => ({ ...p, teamId: 1 })), 100)[0]).toMatch(/one club/);
    expect(squadProblems(squad().map((p, i) => (i === 1 ? { ...p, playerId: 0 } : p)), 100)[0]).toMatch(/twice/);
  });
  it("checks the formation", () => expect(lineupProblems([...Array(2).fill("GOALKEEPER"), ...Array(9).fill("DEFENDER")]).length).toBeGreaterThan(0));

  const pick = (playerId: number, position: TeamPick["position"], over: Partial<TeamPick> = {}): TeamPick => ({ playerId, position, isStarter: true, benchOrder: null, isCaptain: false, isVice: false, ...over });
  const eleven = [pick(1, "GOALKEEPER"), pick(2, "DEFENDER"), pick(3, "DEFENDER"), pick(4, "DEFENDER"), pick(5, "MIDFIELDER"), pick(6, "MIDFIELDER"), pick(7, "MIDFIELDER"), pick(8, "MIDFIELDER"), pick(9, "FORWARD", { isCaptain: true }), pick(10, "FORWARD", { isVice: true }), pick(11, "FORWARD")];
  const bench = [pick(12, "GOALKEEPER", { isStarter: false, benchOrder: 1 }), pick(13, "MIDFIELDER", { isStarter: false, benchOrder: 2 }), pick(14, "DEFENDER", { isStarter: false, benchOrder: 3 })];
  const points = new Map([...eleven, ...bench].map((p) => [p.playerId, 2]));
  const all = new Set(points.keys());
  it("doubles the captain", () => expect(teamTotal([...eleven, ...bench], points, all).points).toBe(24));
  it("passes the armband to the vice-captain", () => {
    const without = new Set([...all].filter((id) => id !== 9));
    const result = teamTotal([...eleven, ...bench], points, without);
    expect(result.points).toBe(24);
    expect(result.counted).toContain(13);
  });
  it("skips a substitute who would break the formation", () => {
    const without = new Set([...all].filter((id) => id !== 2));
    expect(teamTotal([...eleven, ...bench], points, without).counted).toContain(14);
  });
});

describe("prices", () => {
  it("stays between 4.0 and 13.5 in steps of 0.1", () => {
    const star = priceFor("FORWARD", { appearances: 38, minutes: 3400, goals: 60, assists: 20, cleanSheets: 0 });
    expect(star).toBe(13.5);
    expect(priceFor("GOALKEEPER", { appearances: 0, minutes: 0, goals: 0, assists: 0, cleanSheets: 0 })).toBe(4);
  });
  it("does not overpay for one good match", () => expect(priceFor("FORWARD", { appearances: 1, minutes: 90, goals: 3, assists: 0, cleanSheets: 0 })).toBeLessThan(7));
});

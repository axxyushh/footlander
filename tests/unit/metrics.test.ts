import { describe, expect, it } from "vitest";
import { formatMetric, per90, sumRows, type StatRow } from "@/lib/metrics";
import { comparableLine, percentileRank } from "@/server/queries/players";

const row = (over: Partial<StatRow>): StatRow => ({ appearances: 10, starts: 9, minutes: 900, goals: 5, assists: 2, yellowCards: 1, redCards: 0, metrics: {}, ...over });

describe("stat totals", () => {
  it("adds counts and derives rates from the sums, not from averages", () => {
    const { line } = sumRows([row({ metrics: { shots: 10, shotsOnTarget: 5 } }), row({ metrics: { shots: 90, shotsOnTarget: 9 } })]);
    expect(line.goals).toBe(10);
    expect(line.shotAccuracy).toBeCloseTo(14);
  });
  it("flags a metric that only some rows have", () => {
    const { line, partial } = sumRows([row({ metrics: { xg: 4 } }), row({})]);
    expect(line.xg).toBe(4);
    expect(partial).toEqual(["xg"]);
  });
  it("says what a partial metric covers and divides it by those minutes only", () => {
    const { line, cover } = sumRows([row({ goals: 20, metrics: { xg: 18, penaltiesTaken: 4, penaltiesScored: 3 } }), row({ goals: 30, metrics: { penaltiesScored: 6 } })]);
    expect(cover.xg).toEqual({ appearances: 10, minutes: 900, goals: 20 });
    expect(comparableLine(line, "FORWARD", cover).xg).toBeCloseTo(1.8);
    // Nine scored of four taken would be nonsense.
    expect([line.penaltiesScored, line.penaltiesTaken]).toEqual([9, undefined]);
  });
  it("keeps unknown apart from zero", () => {
    const { line } = sumRows([row({ assists: null })]);
    expect(line.assists).toBeUndefined();
    expect(formatMetric("assists", line.assists)).toBe("–");
  });
  it("gives no rate without minutes", () => {
    expect(per90({ goals: 3 }, "goals")).toBeNull();
    expect(per90({ goals: 3, minutes: 270 }, "goals")).toBe(1);
  });
  it("leaves rates alone and hides outfield measures for goalkeepers", () => {
    const line = comparableLine({ minutes: 180, goals: 2, passAccuracy: 80, saves: 6 }, "GOALKEEPER");
    expect(line).toEqual({ passAccuracy: 80, saves: 3 });
  });
});

describe("percentileRank", () => {
  it("counts ties as half", () => expect(percentileRank([1, 2, 2, 3], 2)).toBe(50));
  it("reverses when lower is better", () => {
    expect(percentileRank([1, 2, 3, 4], 1, true)).toBeGreaterThan(80);
    expect(percentileRank([1, 2, 3, 4], 1)).toBeLessThan(20);
  });
});

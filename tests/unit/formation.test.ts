import { describe, expect, it } from "vitest";
import { lines, place } from "@/lib/formation";

const eleven = (positions: string, formation: string | null) => lines(positions.split(",").map((p, i) => ({ position: p.trim(), gridSlot: i + 1 })), formation)?.map((r) => r.map((p) => p.gridSlot));

describe("line-ups on the pitch", () => {
  it("draws the recorded formation, left to right", () => {
    expect(eleven("Goalkeeper, Right-back, Left-back, Left midfield, Centre-back, Centre-back, Attacking midfield, Right midfield, Striker, Attacking midfield, Attacking midfield", "4-2-3-1")).toEqual([[1], [3, 6, 5, 2], [4, 8], [11, 10, 7], [9]]);
    expect(eleven("Goalkeeper, Right-back, Left-back, Central midfield, Centre-back, Centre-back, Right midfield, Left midfield, Striker, Right wing, Left wing", "4-3-3")).toEqual([[1], [3, 6, 5, 2], [8, 4, 7], [11, 9, 10]]);
  });
  it("moves full-backs up with three at the back", () => {
    expect(eleven("Goalkeeper, Right-back, Left-back, Centre-back, Centre-back, Centre-back, Central midfield, Central midfield, Striker, Attacking midfield, Attacking midfield", "3-4-2-1")).toEqual([[1], [6, 5, 4], [3, 8, 7, 2], [11, 10], [9]]);
    expect(eleven("Goalkeeper, Right midfield, Left midfield, Centre-back, Centre-back, Centre-back, Central midfield, Sweeper, Striker, Striker, Central midfield", "3-1-4-2")).toEqual([[1], [6, 5, 4], [8], [3, 11, 7, 2], [10, 9]]);
  });
  it("groups by position when no formation is recorded", () => {
    expect(eleven("goal keeper, center back, center back, left back, right back, center midfielder, center midfielder, left midfielder, right midfielder, center forward, center forward", null)!.map((r) => r.length)).toEqual([1, 4, 4, 2]);
  });
  it("gives up rather than guess", () => {
    expect(eleven("Goalkeeper, Striker", "4-4-2")).toBeUndefined();
    expect(eleven(Array(11).fill("Centre-back").join(","), "4-4-2")).toBeUndefined();
    expect(place("Substitute")).toBeNull();
    expect(place("Left Center Back")).toEqual({ depth: 1, side: -1 });
  });
});

import { describe, expect, it } from "vitest";
import { compareTeamNames, plausibleSpelling, resolvePerson, scorePerson, type PersonRecord } from "@/server/ingest/identity";

const man = (names: string | string[], birthDate?: string, nationality?: string): PersonRecord => ({ names: [names].flat(), birthDate, nationality, gender: "MEN" });

describe("player identity", () => {
  it("matches a short name inside a full legal name when birthdays agree", () => {
    expect(scorePerson(man("Lionel Messi", "1987-06-24"), man("Lionel Andrés Messi Cuccittini", "1987-06-24")).score).toBeGreaterThanOrEqual(0.85);
  });
  it("ignores accents and special letters", () => {
    expect(scorePerson(man("Martin Ødegaard", undefined, "Norway"), man("Martin Odegaard", undefined, "Norway")).score).toBeGreaterThanOrEqual(0.85);
  });
  it("never merges people with different birthdays, even with one name", () => {
    expect(scorePerson(man("Danilo", "1991-07-15", "Brazil"), man("Danilo", "1999-04-29", "Brazil")).score).toBe(0);
  });
  it("does not merge twins", () => {
    const result = resolvePerson(man("Sven Bender", "1989-04-27", "Germany"), [man("Lars Bender", "1989-04-27", "Germany")]);
    expect(result.kind).not.toBe("match");
  });
  it("keeps women's and men's records apart", () => {
    expect(scorePerson({ ...man("Alex Morgan"), gender: "WOMEN" }, man("Alex Morgan")).score).toBe(0);
  });
  it("matches familiar first names for the same country", () => {
    expect(scorePerson(man("Philip Foden", undefined, "England"), man("Phil Foden", undefined, "England")).score).toBeGreaterThanOrEqual(0.85);
    expect(scorePerson(man("Jack Smith", undefined, "England"), man("Jon Smith", undefined, "England")).score).toBeLessThan(0.85);
  });
  it("sends a name-only match for review instead of merging", () => {
    expect(resolvePerson(man("Pepe", undefined, "Portugal"), [man("Pepe")]).kind).toBe("review");
  });
  it("refuses to choose between two equally good candidates", () => {
    const result = resolvePerson(man("João Mário", undefined, "Portugal"), [man("João Mário", undefined, "Portugal"), man("João Mário", undefined, "Portugal")]);
    expect(result.kind).toBe("review");
  });
  it("prefers the candidate with a matching birthday over one without a birthday", () => {
    const right = man("Gonzalo Jara", "1985-08-29", "Chile");
    const result = resolvePerson(man("Gonzalo Jara", "1985-08-29", "Chile"), [man("Gonzalo Jara", undefined, "Chile"), right]);
    expect(result).toMatchObject({ kind: "match", target: right });
  });
  it("treats country spellings as equal", () => {
    expect(scorePerson(man("Matt Turner", undefined, "USA"), man("Matt Turner", undefined, "United States")).score).toBeGreaterThanOrEqual(0.85);
  });
  it("accepts transliterations only through plausibleSpelling", () => {
    expect(plausibleSpelling(["Vitalii Mykolenko"], ["Vitaliy Mykolenko"])).toBe(true);
    expect(plausibleSpelling(["Harry Kane"], ["Bukayo Saka"])).toBe(false);
  });
});

describe("team names", () => {
  it.each([
    ["Arsenal FC", "Arsenal", "core"],
    ["FC Bayern München", "Bayern Munich", "exact"],
    ["Stade Rennais FC 1901", "Rennais", "core"],
    ["Real Madrid CF", "Atlético Madrid", null],
    ["Paris FC", "Paris Saint-Germain", null],
    ["Manchester United", "Manchester City", null],
    ["Côte d'Ivoire", "Ivory Coast", "exact"],
    ["England Women's", "England", "exact"],
    ["RCD Espanyol de Barcelona", "Barcelona", null],
  ])("%s / %s → %s", (a, b, expected) => expect(compareTeamNames(a, b)).toBe(expected));
});

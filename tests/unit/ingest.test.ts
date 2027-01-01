import { dropRepeats, shotX } from "@/server/ingest/shots";
import { describe, expect, it } from "vitest";
import { parseEnv, authMode } from "@/lib/env";
import { countryCode } from "@/server/ingest/countries";
import { roundRobin } from "@/server/ingest/demo";
import { parseKickoff, parseScore } from "@/server/ingest/openfootball";
import { buildTable } from "@/server/ingest/standings";
import { clock, parseMatch, toMetres, type SbEvent, type SbLineup } from "@/server/ingest/statsbomb-parse";
import { seasonLabel } from "@/server/ingest/store";
import { COMPETITIONS } from "@/server/providers/competitions";
import { assertLicensed, LicenceError } from "@/server/providers/registry";
import { buildPassNetwork, type PitchAction } from "@/server/queries/actions";
import { heatGrid } from "@/components/pitch/maps";

describe("StatsBomb parsing", () => {
  const base = { period: 1, minute: 10, second: 0, possession: 1 };
  let n = 0;
  const ev = (type: string, team: number, player: number, over: Partial<SbEvent> = {}): SbEvent => ({ id: `e${++n}`, index: n, ...base, type: { name: type }, team: { id: team }, player: { id: player, name: `P${player}` }, location: [60, 40], ...over });
  const lineups: SbLineup[] = [1, 2].map((team) => ({ team_id: team, lineup: [team * 10, team * 10 + 1].map((id) => ({ player_id: id, player_name: `P${id}`, player_nickname: null, jersey_number: id, positions: [{ position: "Center Forward" }] })) }));
  const xi = (team: number) => ev("Starting XI", team, 0, { tactics: { formation: 442, lineup: [{ player: { id: team * 10 }, position: { id: 23, name: "Center Forward" }, jersey_number: 9 }] } });
  const pass = ev("Pass", 1, 11, { pass: { end_location: [110, 40], recipient: { id: 10 }, goal_assist: true, assisted_shot_id: "shot" } });
  const shot = ev("Shot", 1, 10, { id: "shot", location: [108, 40], shot: { statsbomb_xg: 0.4, end_location: [120, 40], outcome: { name: "Goal" }, type: { name: "Open Play" }, body_part: { name: "Head" }, key_pass_id: pass.id } });
  const events = [xi(1), xi(2), ev("Substitution", 1, 10, { minute: 60, period: 2, substitution: { replacement: { id: 11 } } }), pass, shot, ev("Own Goal Against", 1, 10), ev("Shot", 2, 20, { period: 5, shot: { statsbomb_xg: 0.78, end_location: [120, 40], outcome: { name: "Goal" }, type: { name: "Penalty" }, body_part: { name: "Right Foot" } } })];
  const parsed = parseMatch(events, lineups, 1, 2);
  const player = (id: number) => parsed.players.find((p) => p.playerId === id)!;

  it("credits goal, assist and expected assist", () => {
    expect(player(10).goals).toBe(1);
    expect(player(11).assists).toBe(1);
    expect(player(11).metrics.xa).toBeCloseTo(0.4);
  });
  it("does not count shoot-out penalties as goals", () => expect(player(20).goals).toBe(0));
  it("gives an own goal to the other team's score", () => expect(parsed.events.at(-1)).toMatchObject({ type: "OWN_GOAL", homeScore: 1, awayScore: 1 }));
  it("works out minutes from the substitution", () => expect([player(10).minutes, player(11).minutes]).toEqual([61, 29]));
  it("converts to metres", () => expect(toMetres([120, 80])).toEqual([105, 68]));
  it("shows added time the way a scoreboard does", () => {
    expect(clock({ minute: 46, period: 1 })).toEqual({ minute: 45, addedMinute: 2 });
    expect(clock({ minute: 46, period: 2 })).toEqual({ minute: 47, addedMinute: null });
  });
});

describe("openfootball parsing", () => {
  it("applies summer and winter time", () => {
    expect(parseKickoff({ date: "2026-08-21", time: "20:00" }, "Europe/London").kickoffAt.toISOString()).toBe("2026-08-21T19:00:00.000Z");
    expect(parseKickoff({ date: "2026-12-26", time: "15:00" }, "Europe/London").kickoffAt.toISOString()).toBe("2026-12-26T15:00:00.000Z");
  });
  it("reads explicit offsets", () => expect(parseKickoff({ date: "2026-07-19", time: "15:00 UTC-4" }, null)).toEqual({ kickoffAt: new Date("2026-07-19T19:00:00Z"), kickoffExact: true }));
  it("admits when only the date is known", () => expect(parseKickoff({ date: "2026-07-19" }, null).kickoffExact).toBe(false));
  it("reads both score shapes", () => {
    expect(parseScore([0, 0])).toEqual({ final: [0, 0], half: null, pens: null });
    expect(parseScore({ et: [1, 0], ft: [0, 0], ht: [0, 0] })!.final).toEqual([1, 0]);
    expect(parseScore(undefined)).toBeNull();
  });
});

describe("tables and schedules", () => {
  it("orders by points, then goal difference", () => {
    const at = new Date();
    const table = buildTable([{ homeTeamId: 1, awayTeamId: 2, homeGoals: 1, awayGoals: 0, kickoffAt: at }, { homeTeamId: 3, awayTeamId: 2, homeGoals: 4, awayGoals: 0, kickoffAt: at }], [4]);
    expect(table.map((r) => r.teamId)).toEqual([3, 1, 4, 2]);
    expect(table[0]).toMatchObject({ points: 3, goalsFor: 4, form: "W", position: 1 });
  });
  it("pairs every team once a round and twice a season", () => {
    const rounds = roundRobin(8);
    expect(rounds).toHaveLength(14);
    for (const r of rounds) expect(new Set(r.flat()).size).toBe(8);
    expect(new Set(rounds.flat().map(([a, b]) => `${a}-${b}`)).size).toBe(56);
  });
  it("labels seasons", () => expect([seasonLabel("LEAGUE", 1999), seasonLabel("INTERNATIONAL", 2026)]).toEqual(["1999/00", "2026"]));
});

describe("provider licences", () => {
  it("refuses non-commercial data unless it is allowed", () => {
    expect(() => assertLicensed("11footy", { APP_ENV: "development", ALLOW_NONCOMMERCIAL_DATA: false })).toThrow(LicenceError);
    expect(() => assertLicensed("11footy", { APP_ENV: "production", ALLOW_NONCOMMERCIAL_DATA: true })).not.toThrow();
  });
  it("never lets StatsBomb data into production", () => expect(() => assertLicensed("statsbomb", { APP_ENV: "production", ALLOW_NONCOMMERCIAL_DATA: true })).toThrow(/redistributed/));
  it("maps each provider ID to one competition", () => {
    for (const key of ["11footy", "statsbomb", "openfootball", "api-football", "fjelstul"] as const) {
      const ids = COMPETITIONS.flatMap((c) => c.ids[key] ?? []);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it("finds football countries that ISO does not list", () => expect(["England", "Kosovo", "Côte d'Ivoire", "Korea Republic", "Soviet Union"].map(countryCode)).toEqual(["gb-eng", "xk", "ci", "kr", null]));
});

describe("environment", () => {
  const ok = { DATABASE_URL: "postgresql://x" };
  it("blocks development sign-in in production", () => expect(() => parseEnv({ ...ok, APP_ENV: "production", AUTH_DEV_MODE: "true" })).toThrow(/AUTH_DEV_MODE/));
  it("needs both Clerk keys", () => expect(() => parseEnv({ ...ok, CLERK_SECRET_KEY: "sk" })).toThrow(/both Clerk keys/));
  it("prefers Clerk over development sign-in", () => expect(authMode({ APP_ENV: "development", AUTH_DEV_MODE: true, CLERK_SECRET_KEY: "sk" })).toBe("clerk"));
});

describe("pitch maths", () => {
  const act = (over: Partial<PitchAction>): PitchAction => ({ type: "PASS", minute: 5, x: 50, y: 34, endX: 60, endY: 34, success: true, outcome: null, detail: null, xg: null, playerId: 1, recipientId: 2, teamId: 1, ...over });
  it("puts the hottest cell where the actions are", () => {
    const grid = heatGrid(Array.from({ length: 20 }, () => ({ x: 104.9, y: 0.1 })));
    expect(Math.max(...grid.flat())).toBe(grid[0]![20]);
  });
  it("counts only completed passes between starters before the first change", () => {
    const starters = [1, 2].map((playerId) => ({ playerId, name: String(playerId), shirt: playerId }));
    const net = buildPassNetwork([act({}), act({ playerId: 2, recipientId: 1 }), act({ success: false }), act({ recipientId: 99 }), act({ minute: 70 })], starters, 60);
    expect(net.links).toEqual([{ a: 1, b: 2, count: 2 }]);
  });
});

describe("shot locations", () => {
  it("puts a shot measured from the wrong goal back where it was taken", () => {
    expect(shotX(58.5, null, true)).toBe(93);
    expect(shotX(92, 0.3, true)).toBe(92);
    expect(shotX(58.5, null, false)).toBe(58.5);
  });
  it("drops the second feed's copy of a shot, one for one", () => {
    const shot = (o: object) => ({ fixtureId: 1, playerId: 7, minute: 10, x: 92, y: 34, success: false, xg: null, ...o });
    const a = shot({ xg: 0.3 });
    const copy = shot({ x: 91, minute: 11 });
    const second = shot({ x: 90 });
    const far = shot({ x: 70 });
    const other = shot({ playerId: 8 });
    expect(dropRepeats([a, copy, second, far, other])).toEqual([a, second, far, other]);
    const goal = shot({ success: true, xg: 0.4 });
    expect(dropRepeats([goal, shot({ success: true, x: 70 })])).toEqual([goal]);
    expect(dropRepeats([goal, shot({ success: true, x: 91, minute: 14 })])).toEqual([goal]);
    const later = shot({ success: true, x: 80, minute: 60 });
    expect(dropRepeats([goal, later])).toEqual([goal, later]);
  });
});

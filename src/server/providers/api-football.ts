import { z } from "zod";
import type { EventType, FixtureStatus, PositionGroup } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { db } from "../db";
import { countryCode } from "../ingest/countries";
import { fetchWithRetry, sha256 } from "../ingest/files";
import { IngestStore, type FixtureRecord, type TeamRecord } from "../ingest/store";
import type { LiveEvent, LivePlayer, LiveProvider, LiveSnapshot } from "../live/types";
import { redis } from "../redis";
import { COMPETITIONS } from "./competitions";

/**
 * Adapter for API-Football v3 (https://www.api-football.com/documentation-v3).
 * Written against the published response format. It has not been run with a real key yet:
 * see DATA_SOURCES.md for how to verify it once you have one.
 */
const BASE = "https://v3.football.api-sports.io";

const id = z.number().int();
const team = z.object({ id, name: z.string() });
const person = z.object({ id: id.nullable(), name: z.string().nullable() });

export const afFixture = z.object({
  fixture: z.object({
    id,
    referee: z.string().nullish(),
    timestamp: z.number(),
    venue: z.object({ name: z.string().nullish() }).nullish(),
    status: z.object({ short: z.string(), elapsed: z.number().nullable(), extra: z.number().nullish() }),
  }),
  league: z.object({ id, season: z.number().int(), round: z.string().nullish() }),
  teams: z.object({ home: team, away: team }),
  goals: z.object({ home: z.number().nullable(), away: z.number().nullable() }),
  score: z.object({ halftime: z.object({ home: z.number().nullable(), away: z.number().nullable() }), penalty: z.object({ home: z.number().nullable(), away: z.number().nullable() }) }),
  events: z
    .array(z.object({ time: z.object({ elapsed: z.number(), extra: z.number().nullish() }), team, player: person, assist: person, type: z.string(), detail: z.string(), comments: z.string().nullish() }))
    .nullish(),
  statistics: z.array(z.object({ team, statistics: z.array(z.object({ type: z.string(), value: z.union([z.number(), z.string()]).nullable() })) })).nullish(),
  lineups: z
    .array(
      z.object({
        team,
        formation: z.string().nullish(),
        startXI: z.array(z.object({ player: z.object({ id: id.nullable(), name: z.string(), number: z.number().nullish(), pos: z.string().nullish() }) })),
        substitutes: z.array(z.object({ player: z.object({ id: id.nullable(), name: z.string(), number: z.number().nullish(), pos: z.string().nullish() }) })),
      }),
    )
    .nullish(),
});
export type AfFixture = z.infer<typeof afFixture>;

const envelope = z.object({ errors: z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())]), response: z.array(z.unknown()) });

const STATUS: Record<string, FixtureStatus> = {
  TBD: "SCHEDULED", NS: "SCHEDULED", "1H": "LIVE", HT: "HALF_TIME", "2H": "LIVE", ET: "LIVE", BT: "HALF_TIME", P: "LIVE", LIVE: "LIVE", INT: "LIVE", SUSP: "LIVE",
  FT: "FINISHED", AET: "FINISHED", PEN: "FINISHED", AWD: "FINISHED", WO: "FINISHED", PST: "POSTPONED", CANC: "CANCELLED", ABD: "CANCELLED",
};
const PERIOD: Record<string, string> = { "1H": "First half", HT: "Half-time", "2H": "Second half", ET: "Extra time", BT: "Extra time break", P: "Penalties", SUSP: "Suspended", INT: "Interrupted", FT: "Full-time", AET: "After extra time", PEN: "After penalties" };
const POSITION: Record<string, PositionGroup> = { G: "GOALKEEPER", D: "DEFENDER", M: "MIDFIELDER", F: "FORWARD" };
const STATS: Record<string, string> = {
  "Shots on Goal": "shotsOnTarget", "Total Shots": "shots", "Blocked Shots": "shotsBlocked", Fouls: "fouls", "Corner Kicks": "corners", Offsides: "offsides", "Ball Possession": "possession",
  "Yellow Cards": "yellowCards", "Red Cards": "redCards", "Goalkeeper Saves": "saves", "Total passes": "passes", "Passes accurate": "passesCompleted", expected_goals: "xg",
};

export function eventType(type: string, detail: string): EventType | null {
  if (type === "Goal") return detail === "Own Goal" ? "OWN_GOAL" : detail === "Penalty" ? "PENALTY_GOAL" : detail === "Missed Penalty" ? "PENALTY_MISSED" : "GOAL";
  if (type === "Card") return detail === "Yellow Card" ? "YELLOW_CARD" : detail === "Second Yellow card" ? "SECOND_YELLOW" : "RED_CARD";
  if (type === "subst") return "SUBSTITUTION";
  return type === "Var" ? "VAR" : null;
}

/**
 * The feed gives events no ID. "The player's nth event of this type" survives a corrected minute
 * or a new assist, which a key built from the minute would not.
 */
export function toLiveEvents(raw: NonNullable<AfFixture["events"]>, resolveTeam: (id: number) => number | null, resolvePlayer: (id: number | null) => number | null): LiveEvent[] {
  const seen = new Map<string, number>();
  return raw.flatMap((e): LiveEvent[] => {
    const type = eventType(e.type, e.detail);
    if (!type) return [];
    const base = `api-football:${type}:${e.team.id}:${e.player.id ?? e.player.name ?? "unknown"}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const substitution = type === "SUBSTITUTION";
    // For substitutions the feed puts the player going off first. Ours lists who came on first.
    const [main, other] = substitution ? [e.assist.id, e.player.id] : [e.player.id, e.assist.id];
    return [{ key: `${base}:${n}`, type, minute: e.time.elapsed, addedMinute: e.time.extra ?? null, teamId: resolveTeam(e.team.id), playerId: resolvePlayer(main), relatedPlayerId: resolvePlayer(other), detail: type === "VAR" ? e.detail : (e.comments ?? null) }];
  });
}

export function toStats(rows: { type: string; value: number | string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { type, value } of rows) {
    const key = STATS[type];
    const number = typeof value === "string" ? Number.parseFloat(value) : value;
    if (key && number !== null && Number.isFinite(number)) out[key] = number;
  }
  return out;
}

export class QuotaError extends Error {}

export class ApiFootballProvider implements LiveProvider {
  readonly key = "api-football";
  private readonly store = new IngestStore("api-football");
  private tracked = new Set<number>();

  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetchWithRetry = fetchWithRetry) {}

  /** Counts calls in Redis, so every worker shares one daily allowance. */
  private async spend(): Promise<void> {
    const client = redis();
    if (!client) return;
    const key = `fl:quota:api-football:${new Date().toISOString().slice(0, 10)}`;
    const used = await client.incr(key).catch(() => 0);
    if (used === 1) await client.expire(key, 172_800);
    if (used > env().API_FOOTBALL_DAILY_LIMIT) throw new QuotaError("API-Football's daily request allowance is used up.");
  }

  async request<T extends z.ZodType>(path: string, item: T): Promise<z.output<T>[]> {
    await this.spend();
    const res = await this.fetcher(`${BASE}${path}`, { headers: { "x-apisports-key": this.apiKey } });
    if (!res.ok) throw new Error(`API-Football ${path} answered ${res.status}`);
    const text = await res.text();
    const body = envelope.parse(JSON.parse(text));
    // Errors come back with status 200 and a filled `errors` object.
    if (Array.isArray(body.errors) ? body.errors.length : Object.keys(body.errors).length) throw new Error(`API-Football refused ${path}: ${JSON.stringify(body.errors)}`);
    await this.store.snapshot(path, `${BASE}${path}`, sha256(text), text.length, JSON.parse(text));
    return body.response.map((r) => item.parse(r));
  }

  private leagues(): number[] {
    return env().API_FOOTBALL_LEAGUES.split(",").map(Number).filter(Boolean);
  }

  async upsertFixtures(rows: AfFixture[]): Promise<Map<string, number>> {
    const records: FixtureRecord[] = [];
    const teams: TeamRecord[] = [];
    for (const r of rows) {
      const def = COMPETITIONS.find((c) => c.ids["api-football"] === String(r.league.id));
      if (!def) continue;
      const national = def.kind === "INTERNATIONAL";
      for (const t of [r.teams.home, r.teams.away]) {
        const country = national ? t.name.replace(/ W$/, "") : def.kind === "LEAGUE" ? def.country : null;
        teams.push({ externalId: String(t.id), name: t.name.replace(/ W$/, ""), kind: national ? "NATIONAL" : "CLUB", gender: def.gender, country, countryCode: countryCode(country) });
      }
    }
    const teamIds = await this.store.teams(teams);
    for (const r of rows) {
      const def = COMPETITIONS.find((c) => c.ids["api-football"] === String(r.league.id));
      if (!def) continue;
      const competitionId = await this.store.competition(def);
      const seasonId = await this.store.season(competitionId, def.kind, r.league.season);
      records.push({
        externalId: String(r.fixture.id), competitionId, seasonId, kickoffAt: new Date(r.fixture.timestamp * 1000), kickoffExact: r.fixture.status.short !== "TBD",
        status: STATUS[r.fixture.status.short] ?? "SCHEDULED", homeTeamId: teamIds.get(String(r.teams.home.id))!, awayTeamId: teamIds.get(String(r.teams.away.id))!,
        homeGoals: r.goals.home, awayGoals: r.goals.away, homeHalfTime: r.score.halftime.home, awayHalfTime: r.score.halftime.away, homePens: r.score.penalty.home, awayPens: r.score.penalty.away,
        matchday: Number(/Regular Season - (\d+)/.exec(r.league.round ?? "")?.[1]) || null, stage: r.league.round ?? null, venue: r.fixture.venue?.name ?? null, referee: r.fixture.referee ?? null,
      });
    }
    return (await this.store.fixtures(records)).ids;
  }

  /** Season schedule for every configured league. One request per league. */
  async syncSchedule(): Promise<number> {
    let total = 0;
    for (const league of this.leagues()) {
      const now = new Date();
      const season = env().API_FOOTBALL_SEASON ?? (now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
      const rows = await this.request(`/fixtures?league=${league}&season=${season}`, afFixture);
      await this.upsertFixtures(rows);
      total += rows.length;
    }
    return total;
  }

  /**
   * One request covers every live match in the configured leagues. Matches that drop out of the
   * live list have ended, so they are asked for once more by ID to get the final state.
   */
  async poll(): Promise<LiveSnapshot[]> {
    const observedAt = new Date();
    const live = await this.request(`/fixtures?live=${this.leagues().join("-")}`, afFixture);
    const liveIds = new Set(live.map((r) => r.fixture.id));
    const ended = [...this.tracked].filter((x) => !liveIds.has(x)).slice(0, 20);
    // Requesting by ID also returns line-ups and statistics, which the live list leaves out.
    const wanted = [...liveIds, ...ended].slice(0, 20);
    const detailed = wanted.length ? await this.request(`/fixtures?ids=${wanted.join("-")}`, afFixture) : [];
    const rows = [...detailed, ...live.filter((r) => !wanted.includes(r.fixture.id))];
    this.tracked = liveIds;
    const ids = await this.upsertFixtures(rows.filter((r) => r.fixture.status.short === "NS"));
    const known = await this.store.mapping("FIXTURE");
    const missing = rows.filter((r) => !known.has(String(r.fixture.id)));
    if (missing.length) await this.upsertFixtures(missing);
    const out: LiveSnapshot[] = [];
    for (const r of rows) {
      const fixtureId = ids.get(String(r.fixture.id)) ?? known.get(String(r.fixture.id));
      if (fixtureId) out.push(await this.toSnapshot(r, fixtureId, observedAt));
    }
    return out;
  }

  private async toSnapshot(r: AfFixture, fixtureId: number, observedAt: Date): Promise<LiveSnapshot> {
    const teams = await this.store.mapping("TEAM");
    const T = (x: number) => teams.get(String(x)) ?? null;
    const fixture = await db.fixture.findUniqueOrThrow({ where: { id: fixtureId }, include: { homeTeam: true, awayTeam: true } });
    const squad = (r.lineups ?? []).flatMap((l) => [...l.startXI, ...l.substitutes].filter((p) => p.player.id !== null).map((p) => ({ ...p.player, team: l.team.id })));
    const named = new Map<number, { name: string; pos?: string | null }>();
    for (const p of squad) named.set(p.id!, { name: p.name, pos: p.pos });
    for (const e of r.events ?? []) for (const p of [e.player, e.assist]) if (p.id && p.name && !named.has(p.id)) named.set(p.id, { name: p.name });
    const national = fixture.homeTeam.kind === "NATIONAL";
    // Players are matched by team and shirt number against line-ups already stored, then by name.
    const hints = await this.store.lineupHints(squad.map((p) => ({ externalId: String(p.id), fixtureId, teamId: T(p.team)!, shirt: p.number ?? null })));
    const current = await db.player.findMany({ where: { currentTeamId: { in: [fixture.homeTeamId, fixture.awayTeamId] }, shirtNumber: { not: null } }, select: { id: true, currentTeamId: true, shirtNumber: true } });
    for (const p of squad) {
      const seat = current.find((c) => c.currentTeamId === T(p.team) && c.shirtNumber === p.number);
      if (seat && !hints.has(String(p.id))) hints.set(String(p.id), seat.id);
    }
    const players = await this.store.playersFrom(
      [...named].map(([pid, p]) => {
        const side = squad.find((s) => s.id === pid)?.team;
        const country = national && side ? (T(side) === fixture.homeTeamId ? fixture.homeTeam.name : fixture.awayTeam.name) : null;
        return { externalId: String(pid), fullName: p.name, gender: fixture.homeTeam.gender, positionGroup: POSITION[p.pos ?? ""] ?? null, nationality: country, nationalityCode: countryCode(country) };
      }),
      hints,
    );
    const P = (x: number | null) => (x === null ? null : (players.get(String(x)) ?? null));
    const events = toLiveEvents(r.events ?? [], T, P);
    const elapsed = r.fixture.status.elapsed;
    const lineup = (r.lineups ?? []).flatMap((l): LivePlayer[] =>
      ([[l.startXI, true], [l.substitutes, false]] as const).flatMap(([list, started]) =>
        list.flatMap(({ player: p }, slot): LivePlayer[] => {
          const playerId = P(p.id);
          const teamId = T(l.team.id);
          if (!playerId || !teamId) return [];
          const on = started ? 0 : (events.find((e) => e.type === "SUBSTITUTION" && e.playerId === playerId)?.minute ?? null);
          const off = events.find((e) => (e.type === "SUBSTITUTION" && e.relatedPlayerId === playerId) || (["RED_CARD", "SECOND_YELLOW"].includes(e.type) && e.playerId === playerId))?.minute ?? null;
          const count = (types: string[]) => events.filter((e) => e.playerId === playerId && types.includes(e.type)).length;
          return [{
            playerId, teamId, started, shirtNumber: p.number ?? null, position: p.pos ?? null, gridSlot: started ? slot + 1 : null, minuteOn: on, minuteOff: off,
            minutes: on === null || elapsed === null ? null : Math.max(0, (off ?? elapsed) - on), goals: count(["GOAL", "PENALTY_GOAL"]), assists: events.filter((e) => ["GOAL", "PENALTY_GOAL"].includes(e.type) && e.relatedPlayerId === playerId).length,
            yellowCards: count(["YELLOW_CARD"]), redCards: count(["RED_CARD", "SECOND_YELLOW"]), metrics: {},
          }];
        }),
      ),
    );
    const short = r.fixture.status.short;
    return {
      fixtureId, observedAt, status: STATUS[short] ?? "SCHEDULED", period: PERIOD[short] ?? null, minute: elapsed, addedMinute: r.fixture.status.extra ?? null, homeGoals: r.goals.home ?? 0, awayGoals: r.goals.away ?? 0,
      homePens: r.score.penalty.home, awayPens: r.score.penalty.away, events, players: lineup.length ? lineup : undefined,
      teamStats: (r.statistics ?? []).flatMap((s) => { const teamId = T(s.team.id); return teamId ? [{ teamId, formation: r.lineups?.find((l) => l.team.id === s.team.id)?.formation ?? null, metrics: toStats(s.statistics) }] : []; }),
    };
  }
}

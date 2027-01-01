import { z } from "zod";
import type { Fixture, FixtureStatus, Team } from "@/generated/prisma/client";
import { db } from "../db";
import { deriveStandings } from "../ingest/derive";
import { fetchWithRetry } from "../ingest/files";
import { compareTeamNames } from "../ingest/identity";
import { IngestStore, type FixtureRecord } from "../ingest/store";
import type { LiveProvider, LiveSnapshot } from "../live/types";
import { logger } from "../logger";
import { COMPETITIONS } from "./competitions";

/**
 * Adapter for football-data.org v4 (https://docs.football-data.org/general/v4/). Its free plan covers
 * the current season of twelve competitions with slightly delayed scores and ten requests a minute.
 * It supplies scores and status only: no scorers, line-ups or statistics on that plan.
 */
const BASE = "https://api.football-data.org/v4";
/** Ten a minute, with room to spare. */
const GAP_MS = 6_500;

const pair = z.object({ home: z.number().nullish(), away: z.number().nullish() });
const side = z.object({ id: z.number().nullable(), name: z.string().nullable(), shortName: z.string().nullish(), tla: z.string().nullish(), crest: z.string().nullish() });
export const fdMatch = z.object({
  id: z.number(),
  utcDate: z.string(),
  status: z.string(),
  minute: z.union([z.number(), z.string()]).nullish(),
  injuryTime: z.number().nullish(),
  matchday: z.number().nullish(),
  stage: z.string().nullish(),
  competition: z.object({ code: z.string().nullish() }).nullish(),
  homeTeam: side,
  awayTeam: side,
  score: z.object({ duration: z.string().nullish(), fullTime: pair, halfTime: pair.nullish(), regularTime: pair.nullish(), extraTime: pair.nullish(), penalties: pair.nullish() }),
});
export type FdMatch = z.infer<typeof fdMatch>;

const STATUS: Record<string, FixtureStatus> = {
  SCHEDULED: "SCHEDULED", TIMED: "SCHEDULED", IN_PLAY: "LIVE", LIVE: "LIVE", PAUSED: "HALF_TIME", EXTRA_TIME: "LIVE", PENALTY_SHOOTOUT: "LIVE", SUSPENDED: "LIVE", FINISHED: "FINISHED", AWARDED: "FINISHED", POSTPONED: "POSTPONED", CANCELLED: "CANCELLED",
};
export const fdStatus = (s: string): FixtureStatus => STATUS[s] ?? "SCHEDULED";

/** `fullTime` is the running score. After a shoot-out it includes the penalties, so those are taken out. */
export function fdScore(s: FdMatch["score"]): { home: number | null; away: number | null; homePens: number | null; awayPens: number | null } {
  if (s.duration === "PENALTY_SHOOTOUT" && s.regularTime && typeof s.regularTime.home === "number" && typeof s.regularTime.away === "number") {
    return { home: s.regularTime.home + (s.extraTime?.home ?? 0), away: s.regularTime.away + (s.extraTime?.away ?? 0), homePens: s.penalties?.home ?? null, awayPens: s.penalties?.away ?? null };
  }
  return { home: s.fullTime.home ?? null, away: s.fullTime.away ?? null, homePens: null, awayPens: null };
}

type KnownTeam = Pick<Team, "id" | "name" | "shortName">;

/** Only ever matches a club already in the league. A name it cannot place is left out, never added as a new club. */
export function matchTeam(t: FdMatch["homeTeam"], teams: KnownTeam[]): number | null {
  const names = [t.name, t.shortName].filter((n): n is string => Boolean(n));
  for (const how of ["exact", "core", "contained"] as const) {
    const hits = teams.filter((k) => names.some((n) => compareTeamNames(k.name, n) === how || compareTeamNames(k.shortName, n) === how));
    if (hits.length === 1) return hits[0]!.id;
  }
  return null;
}

type Stored = Pick<Fixture, "id" | "homeTeamId" | "awayTeamId" | "kickoffAt" | "status" | "homeGoals" | "awayGoals" | "eventsSource" | "statsSource">;

/** The stored match this is. One recognised club and the date are enough, because a club plays once a day. */
export function findFixture(m: FdMatch, teams: KnownTeam[], stored: Stored[]): Stored | null {
  const at = Date.parse(m.utcDate);
  const home = matchTeam(m.homeTeam, teams);
  const away = matchTeam(m.awayTeam, teams);
  if (home === null && away === null) return null;
  const near = (days: number) => stored.filter((f) => (home === null || f.homeTeamId === home) && (away === null || f.awayTeamId === away) && Math.abs(f.kickoffAt.getTime() - at) <= days * 86_400_000);
  const close = near(1.5);
  if (close.length === 1) return close[0]!;
  // Each pairing happens once a season at each ground, so a rearranged match can still be found.
  const any = home !== null && away !== null ? near(400) : [];
  return any.length === 1 ? any[0]! : null;
}

const CODED = COMPETITIONS.flatMap((c) => (c.ids["football-data"] ? [{ ...c, code: c.ids["football-data"] }] : []));
const leaguesWithTable = (kind: string) => kind === "LEAGUE";

export class FootballDataProvider implements LiveProvider {
  readonly key = "football-data";
  private readonly store = new IngestStore("football-data");
  private next = 0;

  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetchWithRetry = fetchWithRetry, private readonly gapMs = GAP_MS) {}

  private async request(path: string): Promise<FdMatch[]> {
    const wait = this.next - Date.now();
    this.next = Math.max(Date.now(), this.next) + this.gapMs;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const res = await this.fetcher(`${BASE}${path}`, { headers: { "X-Auth-Token": this.apiKey } });
    if (!res.ok) throw new Error(`football-data.org ${path.split("?")[0]} answered ${res.status}${res.status === 403 ? ". Your plan does not include this competition, or the key is wrong" : ""}.`);
    return z.object({ matches: z.array(fdMatch) }).parse(await res.json()).matches;
  }

  private async context(code: string) {
    const def = CODED.find((c) => c.code === code);
    const season = def && (await db.season.findFirst({ where: { isCurrent: true, competition: { slug: def.slug } }, orderBy: { startYear: "desc" } }));
    if (!def || !season) return null;
    const stored = await db.fixture.findMany({ where: { seasonId: season.id, isReplay: false }, select: { id: true, homeTeamId: true, awayTeamId: true, kickoffAt: true, status: true, homeGoals: true, awayGoals: true, eventsSource: true, statsSource: true } });
    const teams = await db.team.findMany({ where: { id: { in: [...new Set(stored.flatMap((f) => [f.homeTeamId, f.awayTeamId]))] } }, select: { id: true, name: true, shortName: true } });
    return { def, season, stored, teams };
  }

  /** Badges the provider sends with every match. They replace any from a development-only source. */
  private async saveBadges(matches: FdMatch[], teams: KnownTeam[]): Promise<void> {
    const found = new Map<number, string>();
    for (const t of matches.flatMap((m) => [m.homeTeam, m.awayTeam])) {
      const id = t.crest?.startsWith("https://crests.football-data.org/") ? matchTeam(t, teams) : null;
      if (id !== null) found.set(id, t.crest!);
    }
    for (const [id, badgeUrl] of found) await db.team.updateMany({ where: { id, OR: [{ badgeUrl: null }, { badgeUrl: { not: badgeUrl } }] }, data: { badgeUrl, badgeSource: this.key } });
  }

  /** Dates, results and tables for the current season. One request per competition. Sends no notifications. */
  async syncSchedule(): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const { code, slug } of CODED) {
      const c = await this.context(code);
      if (!c) continue;
      let matches: FdMatch[];
      try {
        matches = await this.request(`/competitions/${code}/matches?season=${c.season.startYear}`);
      } catch (err) {
        logger.warn({ err: (err as Error).message, slug }, "competition skipped");
        continue;
      }
      await this.saveBadges(matches, c.teams);
      let changed = 0;
      const created: FixtureRecord[] = [];
      for (const m of matches) {
        const f = findFixture(m, c.teams, c.stored);
        const status = fdStatus(m.status);
        const score = fdScore(m.score);
        const kickoffAt = new Date(m.utcDate);
        if (f) {
          // A finished match already holds a fuller record, and a live one belongs to the live feed.
          if (f.status === "FINISHED" || ["LIVE", "HALF_TIME"].includes(status)) continue;
          if (f.status === status && f.kickoffAt.getTime() === kickoffAt.getTime()) continue;
          const done = status === "FINISHED";
          if (done && (score.home === null || score.away === null)) continue;
          await db.fixture.update({ where: { id: f.id }, data: { kickoffAt, kickoffExact: m.status !== "SCHEDULED", status, ...(done ? { homeGoals: score.home, awayGoals: score.away, homePens: score.homePens, awayPens: score.awayPens, homeHalfTime: m.score.halfTime?.home ?? null, awayHalfTime: m.score.halfTime?.away ?? null, period: null, minute: null } : {}), sourceKey: this.key, lastSyncedAt: new Date() } });
          changed++;
          continue;
        }
        // New knockout rounds. League fixtures are all known from the start, so a miss there is a name problem.
        const home = matchTeam(m.homeTeam, c.teams);
        const away = matchTeam(m.awayTeam, c.teams);
        if (home === null || away === null) {
          if (m.homeTeam.name && m.awayTeam.name) logger.debug({ slug, home: m.homeTeam.name, away: m.awayTeam.name }, "match not recognised");
          continue;
        }
        if (c.def.kind !== "LEAGUE") {
          created.push({ externalId: String(m.id), competitionId: c.season.competitionId, seasonId: c.season.id, kickoffAt, kickoffExact: m.status !== "SCHEDULED", status: ["LIVE", "HALF_TIME"].includes(status) ? "SCHEDULED" : status, homeTeamId: home, awayTeamId: away, homeGoals: status === "FINISHED" ? score.home : null, awayGoals: status === "FINISHED" ? score.away : null, homePens: score.homePens, awayPens: score.awayPens, stage: m.stage ? m.stage.charAt(0) + m.stage.slice(1).toLowerCase().replace(/_/g, " ") : null });
        }
      }
      if (created.length) changed += (await this.store.fixtures(created)).changed.size;
      if (changed && leaguesWithTable(c.def.kind)) {
        // The older table would now disagree with the results beside it.
        await db.teamSeason.deleteMany({ where: { seasonId: c.season.id } });
        await deriveStandings(c.season.id, "footlander");
      }
      out[slug] = changed;
    }
    return out;
  }

  /** One request covers every competition. Matches are asked for from yesterday, so an ending is never missed. */
  async poll(): Promise<LiveSnapshot[]> {
    const observedAt = new Date();
    const day = (offset: number) => new Date(observedAt.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
    const matches = await this.request(`/matches?competitions=${CODED.map((c) => c.code).join(",")}&dateFrom=${day(-1)}&dateTo=${day(1)}`);
    const out: LiveSnapshot[] = [];
    for (const [code, list] of Map.groupBy(matches, (m) => m.competition?.code ?? "")) {
      const active = list.filter((m) => !["SCHEDULED", "TIMED"].includes(m.status));
      if (!active.length) continue;
      const c = await this.context(code);
      if (!c) continue;
      for (const m of active) {
        const f = findFixture(m, c.teams, c.stored);
        const status = fdStatus(m.status);
        const score = fdScore(m.score);
        if (!f || f.status === "FINISHED") continue;
        if (["LIVE", "HALF_TIME", "FINISHED"].includes(status) && (score.home === null || score.away === null)) continue;
        const minute = typeof m.minute === "string" ? Number.parseInt(m.minute, 10) : m.minute;
        out.push({ fixtureId: f.id, observedAt, status, period: m.status === "PAUSED" ? "Half-time" : m.status === "FINISHED" ? "Full-time" : null, minute: Number.isFinite(minute) ? minute! : null, addedMinute: m.injuryTime ?? null, homeGoals: score.home ?? 0, awayGoals: score.away ?? 0, homePens: score.homePens, awayPens: score.awayPens });
      }
    }
    return out;
  }
}

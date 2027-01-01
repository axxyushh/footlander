import { z } from "zod";
import { env } from "@/lib/env";
import { db } from "../db";
import { logger } from "../logger";
import { COMPETITIONS } from "../providers/competitions";
import { fdMatch, findFixture, type FdMatch } from "../providers/football-data";
import { assertLicensed } from "../providers/registry";
import { IngestStore } from "./store";

/**
 * Club badges from TheSportsDB, found through the season's matches. One request lists the first
 * fifteen matches of a league season (the documented limit of the free key), which is every club in
 * its first round. A badge is taken only from a match we also hold, so the club is never guessed
 * from its name alone. Their free key is for development, so this never runs in production.
 */
const BASE = "https://www.thesportsdb.com/api/v1/json/123";
/** The free key allows thirty requests a minute on paper, and fewer over a longer run. */
const GAP_MS = 6_000;
/** When asked to slow down: one minute, then two, then four, before giving up until the next run. */
const WAITS = [1, 2, 4];
/** Most match days asked about per league. Each answer holds up to three matches. */
const DAYS = 24;
const HOST = /^https:\/\/(?:r2|www)\.thesportsdb\.com\/images\/media\/team\/badge\//;

const sdEvent = z.object({
  idEvent: z.string(), dateEvent: z.string().nullish(), strTimestamp: z.string().nullish(),
  strHomeTeam: z.string().nullish(), strAwayTeam: z.string().nullish(), strHomeTeamBadge: z.string().nullish(), strAwayTeamBadge: z.string().nullish(),
});
export type SdEvent = z.infer<typeof sdEvent>;

/** Same shape as a football-data.org match, so the same careful matching applies. */
function toMatch(e: SdEvent): FdMatch | null {
  const at = e.strTimestamp ? `${e.strTimestamp.replace(/Z$/, "")}Z` : e.dateEvent ? `${e.dateEvent}T12:00:00Z` : null;
  if (!at || Number.isNaN(Date.parse(at))) return null;
  return fdMatch.parse({ id: Number(e.idEvent) || 0, utcDate: at, status: "TIMED", homeTeam: { id: null, name: e.strHomeTeam ?? null }, awayTeam: { id: null, name: e.strAwayTeam ?? null }, score: { fullTime: {} } });
}

type Teams = Parameters<typeof findFixture>[1];
type Stored = Parameters<typeof findFixture>[2];

export function badgesFrom(events: SdEvent[], teams: Teams, stored: Stored): Map<number, string> {
  const out = new Map<number, string>();
  for (const e of events) {
    const m = toMatch(e);
    const f = m && findFixture(m, teams, stored);
    if (!f) continue;
    for (const [id, url] of [[f.homeTeamId, e.strHomeTeamBadge], [f.awayTeamId, e.strAwayTeamBadge]] as const) if (url && HOST.test(url) && !out.has(id)) out.set(id, url);
  }
  return out;
}

/** The day with the most of these matches, earliest first. */
function busiestDay(days: string[]): string | undefined {
  const count = new Map<string, number>();
  for (const d of days) count.set(d, (count.get(d) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function ingestBadges(fetcher: typeof fetch = fetch, gapMs = GAP_MS, cooldownMs = 65_000): Promise<{ badges: number; requests: number }> {
  assertLicensed("thesportsdb", env());
  await IngestStore.registerProviders();
  const store = new IngestStore("thesportsdb");
  return store.run("badges", async () => {
    let badges = 0;
    let requests = 0;
    const ask = async (path: string): Promise<SdEvent[]> => {
      const get = () => {
        requests++;
        return fetcher(`${BASE}/${path}`, { signal: AbortSignal.timeout(30_000) });
      };
      let res = await get();
      for (const wait of WAITS) {
        if (res.status !== 429) break;
        await pause(cooldownMs * wait);
        res = await get();
      }
      if (!res.ok) throw new Error(`TheSportsDB answered ${res.status}. Badges found so far are kept; run this again later.`);
      const { events } = z.object({ events: z.array(sdEvent).nullish() }).parse(await res.json());
      await pause(gapMs);
      return events ?? [];
    };
    const coded = COMPETITIONS.flatMap((c) => (c.ids.thesportsdb ? [{ slug: c.slug, id: c.ids.thesportsdb }] : []));
    const seasons = await db.season.findMany({ where: { competition: { slug: { in: coded.map((c) => c.slug) }, isDemo: false } }, include: { competition: { select: { slug: true } } }, orderBy: [{ startYear: "desc" }, { competition: { tier: "asc" } }, { id: "asc" }] });
    // Matches from some years back carry no badges, so a league is left alone from there on.
    const bare = new Set<string>();
    for (const season of seasons) {
      if (bare.has(season.competition.slug)) continue;
      const stored = await db.fixture.findMany({ where: { seasonId: season.id, isReplay: false }, select: { id: true, homeTeamId: true, awayTeamId: true, kickoffAt: true, status: true, homeGoals: true, awayGoals: true, eventsSource: true, statsSource: true } });
      const teams = await db.team.findMany({ where: { id: { in: [...new Set(stored.flatMap((f) => [f.homeTeamId, f.awayTeamId]))] } }, select: { id: true, name: true, shortName: true, badgeUrl: true } });
      // Older seasons are asked for only while they still hold a club without a badge.
      const missing = new Set(teams.filter((t) => !t.badgeUrl).map((t) => t.id));
      if (!missing.size) continue;
      const league = coded.find((c) => c.slug === season.competition.slug)!.id;
      const before = missing.size;
      const take = async (path: string) => {
        const events = await ask(path);
        for (const [id, badgeUrl] of badgesFrom(events, teams, stored)) {
          if (missing.delete(id)) await db.team.update({ where: { id }, data: { badgeUrl, badgeSource: "thesportsdb" } });
        }
        return events;
      };
      const opening = await take(`eventsseason.php?id=${league}&s=${season.startYear}-${season.startYear + 1}`);
      if (opening.length && !opening.some((e) => e.strHomeTeamBadge || e.strAwayTeamBadge)) bare.add(season.competition.slug);
      // The Champions League list opens with qualifiers we do not hold, so this season's remaining clubs are found by their match days.
      const asked = new Set<string>();
      while (season.startYear === seasons[0].startYear && missing.size && asked.size < DAYS) {
        const day = busiestDay(stored.filter((f) => missing.has(f.homeTeamId) || missing.has(f.awayTeamId)).map((f) => f.kickoffAt.toISOString().slice(0, 10)).filter((d) => !asked.has(d)));
        if (!day) break;
        asked.add(day);
        await take(`eventsday.php?d=${day}&l=${league}`);
      }
      badges += before - missing.size;
      if (before > missing.size) logger.info({ league: season.competition.slug, season: season.label, badges: before - missing.size }, "badges added");
    }
    return { badges, requests };
  });
}

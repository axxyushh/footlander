import type { Prisma } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { db } from "../db";
import { COMPETITIONS } from "../providers/competitions";
import { countryCode } from "./countries";
import { deriveStandings } from "./derive";
import { fetchWithRetry, sha256 } from "./files";
import { chunk, IngestStore, type FixtureRecord } from "./store";

const LEAGUES = "https://raw.githubusercontent.com/openfootball/football.json/master";
const WORLD_CUP = "https://raw.githubusercontent.com/openfootball/worldcup.json/master";
const ZONES: Record<string, string> = {
  "en.1": "Europe/London", "pt.1": "Europe/Lisbon", "es.1": "Europe/Madrid", "de.1": "Europe/Berlin", "it.1": "Europe/Rome", "fr.1": "Europe/Paris", "nl.1": "Europe/Amsterdam",
};

type Pair = [number, number];
interface OfGoal {
  name: string;
  minute: string | number;
  penalty?: boolean;
  owngoal?: boolean;
}
export interface OfMatch {
  round?: string;
  group?: string;
  date: string;
  time?: string;
  team1: string;
  team2: string;
  ground?: string;
  score?: { ft?: Pair; ht?: Pair; et?: Pair; p?: Pair } | Pair;
  goals1?: OfGoal[];
  goals2?: OfGoal[];
}

/** Turns a local wall-clock time into UTC using the zone's offset on that date. */
export function zonedToUtc(date: string, time: string, zone: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(guess)
      .map((p) => [p.type, p.value]),
  );
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

export function parseKickoff(m: Pick<OfMatch, "date" | "time">, zone: string | null): { kickoffAt: Date; kickoffExact: boolean } {
  const match = /^(\d{1,2}:\d{2})(?:\s+UTC([+-]\d{1,2}))?/.exec(m.time ?? "");
  if (!match) return { kickoffAt: new Date(`${m.date}T12:00:00Z`), kickoffExact: false };
  const time = match[1]!.padStart(5, "0");
  if (match[2]) return { kickoffAt: new Date(Date.parse(`${m.date}T${time}:00Z`) - Number(match[2]) * 3600_000), kickoffExact: true };
  return zone ? { kickoffAt: zonedToUtc(m.date, time, zone), kickoffExact: true } : { kickoffAt: new Date(`${m.date}T${time}:00Z`), kickoffExact: false };
}

/** The feed writes a score as {ft, ht, et, p} or, now and then, as a bare pair. */
export function parseScore(score: OfMatch["score"]) {
  if (!score) return null;
  if (Array.isArray(score)) return { final: score, half: null, pens: null };
  const final = score.et ?? score.ft;
  return final ? { final, half: score.ht ?? null, pens: score.p ?? null } : null;
}

/**
 * Public-domain fixtures and results. With non-commercial sources enabled, the five biggest leagues
 * already come from 11footy with far more detail, so only the leagues it lacks are loaded.
 */
export async function ingestOpenfootball(options: { seasons?: string[]; leagues?: string[] } = {}): Promise<Record<string, number>> {
  const store = new IngestStore("openfootball");
  const leagues = options.leagues ?? (env().ALLOW_NONCOMMERCIAL_DATA ? ["pt.1", "nl.1"] : Object.keys(ZONES));
  const seasons = options.seasons ?? ["2023-24", "2024-25", "2025-26", "2026-27"];
  return store.run("fixtures", async () => {
    let fixtures = 0;
    let goals = 0;
    const load = async (url: string, resource: string, code: string, year: number) => {
      const res = await fetchWithRetry(url);
      if (res.status === 404) return store.log.warn({ url }, "not published");
      const text = await res.text();
      await store.snapshot(resource, url, sha256(text), text.length);
      const matches = (JSON.parse(text) as { matches: OfMatch[] }).matches.filter((m) => typeof m.team1 === "string" && typeof m.team2 === "string");
      const def = COMPETITIONS.find((c) => c.ids.openfootball === code)!;
      const national = def.kind === "INTERNATIONAL";
      const competitionId = await store.competition(def);
      const days = matches.map((m) => m.date).sort();
      const seasonId = await store.season(competitionId, def.kind, year, { startDate: new Date(days[0]!), endDate: new Date(days.at(-1)!) });
      const real = matches.filter((m) => !national || (countryCode(m.team1) && countryCode(m.team2)));
      const teams = await store.teams(
        real.flatMap((m) => [m.team1, m.team2]).map((name) => {
          const country = national ? name : def.country;
          return { externalId: national ? `nation:${name}` : `${def.countryCode}:${name}`, name, kind: national ? "NATIONAL" : "CLUB", gender: "MEN", country, countryCode: countryCode(country) };
        }),
      );
      const T = (name: string) => teams.get(national ? `nation:${name}` : `${def.countryCode}:${name}`)!;
      const zone = ZONES[code] ?? null;
      const externalId = (m: OfMatch) => `${code}:${year}:${m.team1}:${m.team2}:${national ? m.date : ""}`;
      const records = real.map((m): FixtureRecord => {
        const score = parseScore(m.score);
        const { kickoffAt, kickoffExact } = parseKickoff(m, zone);
        return {
          externalId: externalId(m), competitionId, seasonId, kickoffAt, kickoffExact,
          status: score ? "FINISHED" : "SCHEDULED",
          homeTeamId: T(m.team1), awayTeamId: T(m.team2),
          homeGoals: score?.final[0], awayGoals: score?.final[1], homeHalfTime: score?.half?.[0], awayHalfTime: score?.half?.[1], homePens: score?.pens?.[0], awayPens: score?.pens?.[1],
          matchday: Number(/^Matchday (\d+)$/.exec(m.round ?? "")?.[1]) || null, stage: national ? m.round : null, groupName: m.group ?? null, venue: m.ground ?? null,
        };
      });
      const { ids } = await store.fixtures(records);
      fixtures += records.length;
      if (!national) return deriveStandings(seasonId, "openfootball");
      const owned = new Set((await db.goal.findMany({ where: { seasonId, sourceKey: { not: "openfootball" } }, select: { fixtureId: true }, distinct: ["fixtureId"] })).map((g) => g.fixtureId));
      const rows = real.flatMap((m): Prisma.GoalCreateManyInput[] => {
        const fixtureId = ids.get(externalId(m))!;
        if (owned.has(fixtureId)) return [];
        return ([[m.goals1, m.team1], [m.goals2, m.team2]] as const).flatMap(([list, team]) =>
          (list ?? []).map((g, i) => {
            const [minute, added] = String(g.minute).split("+").map(Number);
            return { fixtureId, dedupeKey: `openfootball:${team}:${i}`, competitionId, seasonId, teamId: T(team), scorerName: g.name, minute: minute || null, addedMinute: added || null, type: g.owngoal ? "Own goal" : g.penalty ? "Penalty" : "Not recorded", isOwnGoal: Boolean(g.owngoal), scoredOn: new Date(m.date), sourceKey: "openfootball" };
          }),
        );
      });
      for (const c of chunk(rows)) await db.goal.createMany({ data: c, skipDuplicates: true });
      goals += rows.length;
    };
    for (const season of seasons) {
      for (const code of leagues) await load(`${LEAGUES}/${season}/${code}.json`, `${season}/${code}`, code, Number(season.slice(0, 4)));
    }
    await load(`${WORLD_CUP}/2026/worldcup.json`, "worldcup/2026", "worldcup", 2026);
    await store.markCurrentSeasons();
    return { fixtures, goals };
  });
}

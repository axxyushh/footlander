import type { FixtureStatus, PositionGroup, Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { COMPETITIONS } from "../providers/competitions";
import { priorityOf } from "../providers/registry";
import { countryCode } from "./countries";
import { deriveSeasonTotals, deriveStandings } from "./derive";
import { fetchWithRetry, sha256 } from "./files";
import { chunk, IngestStore, type FixtureRecord, type PlayerRecord, type TeamRecord } from "./store";
import { parseMatch, type SbEvent, type SbLineup } from "./statsbomb-parse";

const BASE = "https://raw.githubusercontent.com/statsbomb/open-data/master/data";

/** competition:season pairs. Any pair from StatsBomb's competitions.json works. */
export const STATSBOMB_DEFAULT = ["43:106", "55:282", "72:107", "53:315", "37:281"];

interface SbMatch {
  match_id: number;
  match_date: string;
  kick_off: string | null;
  season: { season_name: string };
  home_team: { home_team_id: number; home_team_name: string; country: { name: string }; managers?: { name: string }[] };
  away_team: { away_team_id: number; away_team_name: string; country: { name: string }; managers?: { name: string }[] };
  home_score: number;
  away_score: number;
  match_week: number;
  competition_stage: { name: string };
  stadium?: { name: string };
  referee?: { name: string };
}

async function get<T>(path: string): Promise<{ data: T; text: string }> {
  const res = await fetchWithRetry(`${BASE}/${path}`);
  if (!res.ok) throw new Error(`StatsBomb ${path}: ${res.status}`);
  const text = await res.text();
  return { data: JSON.parse(text) as T, text };
}

async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]!);
      }
    }),
  );
  return out;
}

const cleanTeam = (name: string) => name.replace(/\s+(Women's|Women|WFC|LFC|FCW)$/i, "").trim();

function positionGroup(position: string | undefined): PositionGroup | null {
  if (!position) return null;
  if (position === "Goalkeeper") return "GOALKEEPER";
  if (/Back/.test(position)) return "DEFENDER";
  if (/Midfield/.test(position)) return "MIDFIELDER";
  return "FORWARD";
}

const plainPosition = (p: string) =>
  p.replace(/^(Right|Left) Center Back$|^Center Back$/, "Centre-back").replace(/^(Left|Right) Back$/, "$1-back").replace(/^(Left|Right) Wing Back$/, "$1 wing-back")
    .replace(/^(Right |Left )?Center Forward$/, "Striker").replace(/^(Right |Left )?Center Defensive Midfield$|^(Right |Left )Defensive Midfield$/, "Defensive midfield")
    .replace(/^(Right |Left )?Center Midfield$/, "Central midfield").replace(/^(Right |Left )?(Center )?Attacking Midfield$/, "Attacking midfield")
    .replace(/^(Left|Right) (Wing|Midfield)$/, (_m, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace("Secondary Striker", "Second striker");

export async function ingestStatsbomb(pairs: string[] = STATSBOMB_DEFAULT, force = false): Promise<Record<string, number>> {
  const store = new IngestStore("statsbomb");
  return store.run("open-data", async () => {
    const totals = { matches: 0, actions: 0, skipped: 0 };
    for (const pair of pairs) {
      const [competition, season] = pair.split(":");
      const def = COMPETITIONS.find((c) => c.ids.statsbomb === competition);
      if (!def || !season) throw new Error(`StatsBomb competition ${pair} is not in the curated table (src/server/providers/competitions.ts).`);
      const { data: matches, text } = await get<SbMatch[]>(`matches/${competition}/${season}.json`);
      await store.snapshot(`matches/${pair}`, `${BASE}/matches/${competition}/${season}.json`, sha256(text), text.length);
      const competitionId = await store.competition(def);
      const seasonId = await store.season(competitionId, def.kind, Number(matches[0]!.season.season_name.slice(0, 4)));
      const national = def.kind === "INTERNATIONAL";

      const teamRecords = matches.flatMap((m): TeamRecord[] =>
        ([["home", m.home_team], ["away", m.away_team]] as const).map(([side, t]) => {
          const raw = t as unknown as Record<string, unknown>;
          const name = cleanTeam(String(raw[`${side}_team_name`]));
          const country = national ? name : t.country.name;
          return { externalId: String(raw[`${side}_team_id`]), name, kind: national ? "NATIONAL" : "CLUB", gender: def.gender, country, countryCode: countryCode(country) };
        }),
      );
      const teams = await store.teams(teamRecords);
      const T = (id: number) => teams.get(String(id))!;

      const lineups = new Map<number, SbLineup[]>();
      await pool(matches, 8, async (m) => lineups.set(m.match_id, (await get<SbLineup[]>(`lineups/${m.match_id}.json`)).data));
      const records: FixtureRecord[] = matches.map((m) => ({
        externalId: String(m.match_id),
        competitionId,
        seasonId,
        kickoffAt: new Date(`${m.match_date}T${(m.kick_off ?? "12:00:00").slice(0, 8)}Z`),
        // Local kick-off time without a zone, so only the date can be trusted.
        kickoffExact: false,
        status: "FINISHED" as FixtureStatus,
        homeTeamId: T(m.home_team.home_team_id),
        awayTeamId: T(m.away_team.away_team_id),
        homeGoals: m.home_score,
        awayGoals: m.away_score,
        stage: national ? m.competition_stage.name : null,
        matchday: m.match_week,
        venue: m.stadium?.name,
        referee: m.referee?.name,
      }));
      const { ids } = await store.fixtures(records);
      const hints = await store.lineupHints(
        matches.flatMap((m) => lineups.get(m.match_id)!.flatMap((side) => side.lineup.map((l) => ({ externalId: String(l.player_id), fixtureId: ids.get(String(m.match_id))!, teamId: T(side.team_id), shirt: l.jersey_number })))),
      );
      const people = new Map<number, PlayerRecord & { votes: Map<string, number> }>();
      for (const side of [...lineups.values()].flat()) {
        const teamName = teamRecords.find((t) => t.externalId === String(side.team_id))!.name;
        for (const l of side.lineup) {
          const country = national ? teamName : (l.country?.name ?? null);
          const prev = people.get(l.player_id);
          const votes = prev?.votes ?? new Map<string, number>();
          const position = l.positions[0]?.position;
          if (position) votes.set(position, (votes.get(position) ?? 0) + 1);
          people.set(l.player_id, {
            externalId: String(l.player_id),
            // The nickname is the name fans use: "Marta", not "Marta Vieira da Silva".
            fullName: l.player_nickname ?? l.player_name,
            aliases: l.player_nickname ? [l.player_name] : [],
            gender: def.gender,
            nationality: country,
            nationalityCode: countryCode(country),
            votes,
          });
        }
      }
      const players = await store.playersFrom(
        [...people.values()].map(({ votes, ...r }) => {
          const ranked = [...votes].sort((a, b) => b[1] - a[1]).map(([p]) => p);
          return { ...r, positionGroup: positionGroup(ranked[0]), primaryPosition: ranked[0] ? plainPosition(ranked[0]) : null, otherPositions: [...new Set(ranked.slice(1).map(plainPosition))].filter((p) => p !== plainPosition(ranked[0]!)).slice(0, 2) };
        }),
        hints,
      );
      const P = (id: number | null) => (id === null ? null : (players.get(String(id)) ?? null));
      if (national) {
        for (const side of [...lineups.values()].flat()) {
          await db.player.updateMany({ where: { id: { in: side.lineup.map((l) => P(l.player_id)!).filter(Boolean) }, nationalTeamId: null }, data: { nationalTeamId: T(side.team_id) } });
        }
      }

      const state = new Map((await db.fixture.findMany({ where: { id: { in: records.map((r) => ids.get(r.externalId)!) } }, include: { actions: { where: { sourceKey: "statsbomb" }, take: 1, select: { id: true } } } })).map((f) => [f.id, f]));

      await pool(matches, 4, async (m) => {
        const fixtureId = ids.get(String(m.match_id))!;
        const fixture = state.get(fixtureId)!;
        if (!force && fixture.actions.length > 0) {
          totals.skipped += 1;
          return;
        }
        const { data: events } = await get<SbEvent[]>(`events/${m.match_id}.json`);
        const parsed = parseMatch(events, lineups.get(m.match_id)!, m.home_team.home_team_id, m.away_team.away_team_id);
        // A better source may own this match's lineups and events. Then only fill what it lacks.
        const owns = priorityOf(fixture.statsSource) <= priorityOf("statsbomb");
        const swapped = fixture.homeTeamId !== T(m.home_team.home_team_id);
        const side = (h: number | null, a: number | null) => (swapped ? { homeScore: a, awayScore: h } : { homeScore: h, awayScore: a });
        const actions: Prisma.MatchActionCreateManyInput[] = parsed.actions.map((a) => ({ ...a, fixtureId, teamId: T(a.teamId), playerId: P(a.playerId), recipientId: P(a.recipientId), sourceKey: "statsbomb" }));
        const squad = parsed.players.flatMap((p) => {
          const playerId = P(p.playerId);
          return playerId ? [{ ...p, playerId, teamId: T(p.teamId), fixtureId, onBench: !p.started, sourceKey: "statsbomb" }] : [];
        });
        await db.$transaction(
          async (tx) => {
            await tx.matchAction.deleteMany({ where: { fixtureId } });
            for (const c of chunk(actions, 2_000)) await tx.matchAction.createMany({ data: c });
            if (owns) {
              await tx.playerMatchStats.deleteMany({ where: { fixtureId } });
              await tx.playerMatchStats.createMany({ data: squad, skipDuplicates: true });
              await tx.matchEvent.deleteMany({ where: { fixtureId } });
              await tx.matchEvent.createMany({
                data: parsed.events.map(({ key, shot: _shot, homeScore, awayScore, ...e }) => ({ ...e, ...side(homeScore, awayScore), fixtureId, dedupeKey: `statsbomb:${key}`, teamId: T(e.teamId), playerId: P(e.playerId), relatedPlayerId: P(e.relatedPlayerId), sourceKey: "statsbomb" })),
              });
              await tx.goal.deleteMany({ where: { fixtureId } });
              await tx.goal.createMany({
                data: parsed.events
                  .filter((e) => ["GOAL", "PENALTY_GOAL", "OWN_GOAL"].includes(e.type))
                  .map((e) => {
                    const own = e.type === "OWN_GOAL";
                    const scorerId = P(e.playerId);
                    const rival = e.teamId === m.home_team.home_team_id ? m.away_team.away_team_id : m.home_team.home_team_id;
                    return {
                      fixtureId, dedupeKey: `statsbomb:${e.key}`, competitionId, seasonId, teamId: T(own ? rival : e.teamId), scorerId,
                      scorerName: people.get(e.playerId ?? -1)?.fullName ?? "Unknown", assisterId: P(e.relatedPlayerId), minute: e.minute, addedMinute: e.addedMinute,
                      type: own ? "Own goal" : e.type === "PENALTY_GOAL" ? "Penalty" : e.shot?.type === "Free Kick" ? "Free kick" : e.shot?.bodyPart === "Head" ? "Header" : "Open play",
                      isOwnGoal: own, bodyPart: e.shot?.bodyPart.toLowerCase() ?? null, x: e.shot?.x, y: e.shot?.y, xg: e.shot?.xg, ...side(e.homeScore, e.awayScore),
                      scoredOn: fixture.kickoffAt, sourceKey: "statsbomb",
                    };
                  }),
              });
            } else {
              const extra = JSON.stringify(squad.map((p) => ({ id: p.playerId, m: p.metrics })));
              await tx.$executeRaw`
                UPDATE "PlayerMatchStats" s SET metrics = x.m || s.metrics FROM jsonb_to_recordset(${extra}::jsonb) AS x(id int, m jsonb)
                WHERE s."fixtureId" = ${fixtureId} AND s."playerId" = x.id`;
            }
            for (const [teamId, t] of Object.entries(parsed.teams)) {
              const where = { fixtureId_teamId: { fixtureId, teamId: T(Number(teamId)) } };
              const prior = await tx.fixtureTeamStats.findUnique({ where });
              const metrics = { ...t.metrics, ...(owns ? {} : ((prior?.metrics ?? {}) as Record<string, number>)) };
              await tx.fixtureTeamStats.upsert({ where, create: { fixtureId, teamId: T(Number(teamId)), formation: t.formation, metrics, sourceKey: "statsbomb" }, update: { metrics, formation: prior?.formation ?? t.formation } });
            }
            await tx.fixture.update({ where: { id: fixtureId }, data: { hasActions: true, ...(owns ? { eventsSource: "statsbomb", statsSource: "statsbomb" } : {}) } });
          },
          { timeout: 120_000, maxWait: 60_000 },
        );
        totals.matches += 1;
        totals.actions += actions.length;
      });
      await deriveSeasonTotals(seasonId, "statsbomb");
      if (def.kind === "LEAGUE") await deriveStandings(seasonId, "statsbomb");
      if (def.kind === "LEAGUE") await setCurrentClubs(seasonId);
      store.log.info({ competition: def.slug, matches: matches.length }, "competition loaded");
    }
    await store.markCurrentSeasons();
    return totals;
  });
}

/** Women's clubs come only from match squads here, so record what was seen and when. */
async function setCurrentClubs(seasonId: number): Promise<void> {
  await db.$executeRaw`
    INSERT INTO "PlayerTeamHistory" ("playerId", "teamId", "fromDate", "toDate", "shirtNumber", "sourceKey")
    SELECT m."playerId", m."teamId", min(f."kickoffAt")::date, max(f."kickoffAt")::date, max(m."shirtNumber"), 'statsbomb'
    FROM "PlayerMatchStats" m JOIN "Fixture" f ON f.id = m."fixtureId" WHERE f."seasonId" = ${seasonId} GROUP BY 1, 2
    ON CONFLICT DO NOTHING`;
}


import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import type { EventType, PositionGroup, Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { COMPETITIONS } from "../providers/competitions";
import { priorityOf } from "../providers/registry";
import { countryCode } from "./countries";
import { download, fileSize, sha256File } from "./files";
import { chunk, IngestStore, type FixtureRecord, type PlayerRecord } from "./store";

const BASE = "https://raw.githubusercontent.com/jfjelstul/worldcup/master/data-csv";
type Row = Record<string, string>;

const known = (v: string | undefined) => (v && v !== "not applicable" && v !== "not available" ? v : null);
const GROUPS: Record<string, PositionGroup> = { GK: "GOALKEEPER", DF: "DEFENDER", MF: "MIDFIELDER", FW: "FORWARD" };
const isWomen = (tournament: string) => tournament.includes("Women's");

/** Every men's World Cup from 1930 to 2022 and women's from 1991 to 2019. */
export async function ingestFjelstul(refresh = false): Promise<Record<string, number>> {
  const store = new IngestStore("fjelstul");
  const load = async (name: string): Promise<Row[]> => {
    const file = await download(`${BASE}/${name}.csv`, `fjelstul/${name}.csv`, refresh);
    await store.snapshot(`${name}.csv`, `${BASE}/${name}.csv`, await sha256File(file), await fileSize(file));
    return parse(await readFile(file), { columns: true, skip_empty_lines: true });
  };
  return store.run("world-cups", async () => {
    const tournaments = await load("tournaments");
    const matches = await load("matches");
    const squads = await load("squads");
    const people = new Map((await load("players")).map((p) => [p.player_id!, p]));

    const seasons = new Map<string, { id: number; competitionId: number; women: boolean }>();
    for (const women of [false, true]) {
      const def = COMPETITIONS.find((c) => c.ids.fjelstul === (women ? "W" : "M"))!;
      const competitionId = await store.competition(def);
      for (const t of tournaments.filter((x) => isWomen(x.tournament_name!) === women)) {
        const id = await store.season(competitionId, def.kind, Number(t.year), { startDate: new Date(t.start_date!), endDate: new Date(t.end_date!) });
        seasons.set(t.tournament_id!, { id, competitionId, women });
      }
    }
    // Men's and women's sides share one ID in the source, so the gender goes into ours.
    // "Yugoslavia" in 1998 was the new federal republic, not the state that played until 1990.
    const newYugoslavia = (tournament: string, name: string) => name === "Yugoslavia" && Number(tournament.slice(-4)) >= 1994;
    const yugoslavia = matches.flatMap((m) => [[m.home_team_id, m.home_team_name], [m.away_team_id, m.away_team_name]]).find(([, n]) => n === "Yugoslavia")?.[0];
    const teamKey = (tournament: string, team: string) => `${team}:${seasons.get(tournament)!.women ? "W" : "M"}${team === yugoslavia && newYugoslavia(tournament, "Yugoslavia") ? ":FR" : ""}`;
    const nameIn = (tournament: string, name: string) => (newYugoslavia(tournament, name) ? "FR Yugoslavia" : name);
    const teams = await store.teams(
      matches.flatMap((m) =>
        (["home", "away"] as const).map((s) => ({
          externalId: teamKey(m.tournament_id!, m[`${s}_team_id`]!),
          name: nameIn(m.tournament_id!, m[`${s}_team_name`]!),
          kind: "NATIONAL" as const,
          gender: seasons.get(m.tournament_id!)!.women ? ("WOMEN" as const) : ("MEN" as const),
          country: nameIn(m.tournament_id!, m[`${s}_team_name`]!),
          countryCode: countryCode(m[`${s}_team_name`]!),
        })),
      ),
    );

    const byMatch = new Map(matches.map((m) => [m.match_id!, m]));
    const records = matches.map((m): FixtureRecord => {
      const s = seasons.get(m.tournament_id!)!;
      return {
        externalId: m.match_id!,
        competitionId: s.competitionId,
        seasonId: s.id,
        kickoffAt: new Date(`${m.match_date}T${m.match_time || "12:00"}:00Z`),
        kickoffExact: false,
        status: "FINISHED",
        homeTeamId: teams.get(teamKey(m.tournament_id!, m.home_team_id!))!,
        awayTeamId: teams.get(teamKey(m.tournament_id!, m.away_team_id!))!,
        homeGoals: Number(m.home_team_score),
        awayGoals: Number(m.away_team_score),
        homePens: m.penalty_shootout === "1" ? Number(m.home_team_score_penalties) : null,
        awayPens: m.penalty_shootout === "1" ? Number(m.away_team_score_penalties) : null,
        stage: m.stage_name,
        groupName: known(m.group_name),
        venue: `${m.stadium_name}, ${m.city_name}`,
      };
    });
    const { ids } = await store.fixtures(records);
    const appearances = await load("player_appearances");
    const hints = await store.lineupHints(
      appearances.map((a) => ({ externalId: a.player_id!, fixtureId: ids.get(a.match_id!)!, teamId: teams.get(teamKey(a.tournament_id!, a.team_id!))!, shirt: Number(a.shirt_number) || null })),
    );

    const lastSquad = new Map<string, Row>();
    for (const s of squads) lastSquad.set(s.player_id!, s);
    const players = await store.playersFrom(
      [...lastSquad.values()].map((s): PlayerRecord => {
        const p = people.get(s.player_id!)!;
        const given = known(p.given_name);
        return {
          externalId: s.player_id!,
          fullName: given ? `${given} ${p.family_name}` : p.family_name!,
          gender: p.female === "1" ? "WOMEN" : "MEN",
          birthDate: /^\d{4}-\d{2}-\d{2}$/.test(p.birth_date!) ? p.birth_date : null,
          nationality: s.team_name,
          nationalityCode: countryCode(s.team_name),
          positionGroup: GROUPS[s.position_code!] ?? null,
          wikipediaUrl: known(p.player_wikipedia_link),
        };
      }),
      hints,
    );
    const P = (id: string | undefined) => players.get(id ?? "") ?? null;

    const fixtures = new Map((await db.fixture.findMany({ where: { id: { in: [...ids.values()] } }, include: { goals: { take: 1, select: { sourceKey: true } } } })).map((f) => [f.id, f]));
    const mine = priorityOf("fjelstul");

    // Goals, unless a higher-priority source already lists them for that match.
    const goals = await load("goals");
    const running = new Map<string, { home: number; away: number }>();
    const goalRows: Prisma.GoalCreateManyInput[] = [];
    const events: Prisma.MatchEventCreateManyInput[] = [];
    for (const [i, g] of goals.entries()) {
      const m = byMatch.get(g.match_id!)!;
      const fixtureId = ids.get(g.match_id!)!;
      const f = fixtures.get(fixtureId)!;
      const s = seasons.get(g.tournament_id!)!;
      const tally = running.get(g.match_id!) ?? { home: 0, away: 0 };
      if (g.home_team === "1") tally.home += 1;
      else tally.away += 1;
      running.set(g.match_id!, tally);
      const own = g.own_goal === "1";
      const teamId = teams.get(teamKey(g.tournament_id!, g.team_id!))!;
      const flipped = f.homeTeamId !== teams.get(teamKey(g.tournament_id!, m.home_team_id!));
      const score = flipped ? { homeScore: tally.away, awayScore: tally.home } : { homeScore: tally.home, awayScore: tally.away };
      const minute = Number(g.minute_regulation);
      const addedMinute = Number(g.minute_stoppage) || null;
      const given = known(g.given_name);
      if (!f.goals[0] || priorityOf(f.goals[0].sourceKey) <= mine) {
        goalRows.push({
          fixtureId, dedupeKey: `fjelstul:${g.goal_id}`, competitionId: s.competitionId, seasonId: s.id, teamId, scorerId: P(g.player_id), scorerName: given ? `${given} ${g.family_name}` : g.family_name!,
          minute, addedMinute, type: own ? "Own goal" : g.penalty === "1" ? "Penalty" : "Not recorded", isOwnGoal: own, ...score, scoredOn: new Date(m.match_date!), sourceKey: "fjelstul",
        });
      }
      if (priorityOf(f.eventsSource) <= mine) {
        // An own goal event belongs to the player's own side; the goal belongs to the opponent.
        const side = own ? teams.get(teamKey(g.tournament_id!, g.player_team_id!))! : teamId;
        events.push({ fixtureId, dedupeKey: `fjelstul:${g.goal_id}`, sequence: minute * 100 + (addedMinute ?? 0) * 2 + (i % 2), type: own ? "OWN_GOAL" : g.penalty === "1" ? "PENALTY_GOAL" : "GOAL", minute, addedMinute, teamId: side, playerId: P(g.player_id), ...score, sourceKey: "fjelstul" });
      }
    }
    for (const b of await load("bookings")) {
      const fixtureId = ids.get(b.match_id!)!;
      if (priorityOf(fixtures.get(fixtureId)!.eventsSource) > mine) continue;
      const type: EventType = b.second_yellow_card === "1" ? "SECOND_YELLOW" : b.red_card === "1" ? "RED_CARD" : "YELLOW_CARD";
      const minute = Number(b.minute_regulation);
      events.push({ fixtureId, dedupeKey: `fjelstul:${b.booking_id}`, sequence: minute * 100 + 50, type, minute, addedMinute: Number(b.minute_stoppage) || null, teamId: teams.get(teamKey(b.tournament_id!, b.team_id!)), playerId: P(b.player_id), sourceKey: "fjelstul" });
    }

    // Appearances exist from 1970. The source has no minutes, so none are claimed.
    const goalCount = new Map<string, number>();
    for (const g of goals) if (g.own_goal !== "1") goalCount.set(`${g.match_id}:${g.player_id}`, (goalCount.get(`${g.match_id}:${g.player_id}`) ?? 0) + 1);
    const lineups = appearances.flatMap((a): Prisma.PlayerMatchStatsCreateManyInput[] => {
      const fixtureId = ids.get(a.match_id!)!;
      const playerId = P(a.player_id);
      if (!playerId || priorityOf(fixtures.get(fixtureId)!.statsSource) > mine) return [];
      const started = a.starter === "1";
      return [{ fixtureId, playerId, teamId: teams.get(teamKey(a.tournament_id!, a.team_id!))!, started, onBench: !started, shirtNumber: Number(a.shirt_number) || null, position: known(a.position_name), minuteOn: started ? 0 : null, goals: goalCount.get(`${a.match_id}:${a.player_id}`) ?? 0, sourceKey: "fjelstul" }];
    });

    const seasonStats = new Map<string, Prisma.PlayerSeasonStatsCreateManyInput>();
    for (const a of appearances) {
      const playerId = P(a.player_id);
      if (!playerId) continue;
      const s = seasons.get(a.tournament_id!)!;
      const teamId = teams.get(teamKey(a.tournament_id!, a.team_id!))!;
      const key = `${playerId}:${teamId}:${s.id}`;
      const row = seasonStats.get(key) ?? { playerId, teamId, seasonId: s.id, startYear: Number(a.tournament_id!.slice(-4)), appearances: 0, starts: 0, goals: 0, sourceKey: "fjelstul" };
      row.appearances = row.appearances! + 1;
      row.starts = row.starts! + (a.starter === "1" ? 1 : 0);
      row.goals = row.goals! + (goalCount.get(`${a.match_id}:${a.player_id}`) ?? 0);
      seasonStats.set(key, row);
    }

    const tables = (await load("group_standings")).map((r): Prisma.TeamSeasonCreateManyInput => {
      const [played, won, drawn, lost, goalsFor, goalsAgainst, points, position] = [r.played, r.wins, r.draws, r.losses, r.goals_for, r.goals_against, r.points, r.position].map(Number) as [number, number, number, number, number, number, number, number];
      const group = known(r.group_name) ?? "Final round";
      return { teamId: teams.get(teamKey(r.tournament_id!, r.team_id!))!, seasonId: seasons.get(r.tournament_id!)!.id, groupName: r.stage_number === "1" ? group : `${r.stage_name}, ${group}`, played, won, drawn, lost, goalsFor, goalsAgainst, points, position, sourceKey: "fjelstul" };
    });
    // Same group, two spellings ("Group 1", "Group A"): keep whichever provider ranks higher.
    const covered = new Set((await db.teamSeason.findMany({ where: { sourceKey: "11footy", seasonId: { in: [...seasons.values()].map((s) => s.id) } }, select: { seasonId: true }, distinct: ["seasonId"] })).map((r) => r.seasonId));

    const honours: Prisma.AchievementCreateManyInput[] = [];
    for (const t of tournaments) {
      const s = seasons.get(t.tournament_id!)!;
      const title = s.women ? "Women's World Cup winner" : "World Cup winner";
      const team = matches.find((m) => m.tournament_id === t.tournament_id && [m.home_team_name, m.away_team_name].includes(t.winner));
      if (team) {
        const winnerId = team.home_team_name === t.winner ? team.home_team_id! : team.away_team_id!;
        honours.push({ dedupeKey: `fjelstul:team:${t.tournament_id}`, kind: "TROPHY", title, year: Number(t.year), seasonId: s.id, teamId: teams.get(teamKey(t.tournament_id!, winnerId)), sourceKey: "fjelstul" });
      }
      for (const p of squads.filter((q) => q.tournament_id === t.tournament_id && q.team_name === t.winner)) {
        if (P(p.player_id)) honours.push({ dedupeKey: `fjelstul:squad:${t.tournament_id}:${p.player_id}`, kind: "TROPHY", title, year: Number(t.year), seasonId: s.id, playerId: P(p.player_id), sourceKey: "fjelstul" });
      }
    }
    for (const a of await load("award_winners")) {
      const s = seasons.get(a.tournament_id!)!;
      if (P(a.player_id)) honours.push({ dedupeKey: `fjelstul:award:${a.key_id}`, kind: "AWARD", title: `${a.award_name}, ${s.women ? "Women's World Cup" : "World Cup"}`, year: Number(a.tournament_id!.slice(-4)), seasonId: s.id, playerId: P(a.player_id), sourceKey: "fjelstul" });
    }

    await db.$transaction(
      async (tx) => {
        const own = { sourceKey: "fjelstul" };
        await tx.goal.deleteMany({ where: own });
        await tx.matchEvent.deleteMany({ where: own });
        await tx.playerMatchStats.deleteMany({ where: own });
        await tx.playerSeasonStats.deleteMany({ where: own });
        await tx.teamSeason.deleteMany({ where: own });
        await tx.achievement.deleteMany({ where: own });
        for (const c of chunk(goalRows)) await tx.goal.createMany({ data: c, skipDuplicates: true });
        for (const c of chunk(events)) await tx.matchEvent.createMany({ data: c, skipDuplicates: true });
        for (const c of chunk(lineups, 2_000)) await tx.playerMatchStats.createMany({ data: c, skipDuplicates: true });
        for (const c of chunk([...seasonStats.values()], 2_000)) await tx.playerSeasonStats.createMany({ data: c, skipDuplicates: true });
        for (const c of chunk(tables.filter((t) => !covered.has(t.seasonId)))) await tx.teamSeason.createMany({ data: c, skipDuplicates: true });
        for (const c of chunk(honours)) await tx.achievement.createMany({ data: c, skipDuplicates: true });
        await tx.fixture.updateMany({ where: { id: { in: [...new Set(events.map((e) => e.fixtureId))] }, eventsSource: null }, data: { eventsSource: "fjelstul" } });
        await tx.fixture.updateMany({ where: { id: { in: [...new Set(lineups.map((e) => e.fixtureId))] }, statsSource: null }, data: { statsSource: "fjelstul" } });
      },
      { timeout: 180_000 },
    );
    const nationals = [...lastSquad.values()].flatMap((s) => (P(s.player_id) ? [{ id: P(s.player_id), team: teams.get(teamKey(s.tournament_id!, s.team_id!)) }] : []));
    await db.$executeRaw`UPDATE "Player" p SET "nationalTeamId" = x.team FROM jsonb_to_recordset(${JSON.stringify(nationals)}::jsonb) AS x(id int, team int) WHERE p.id = x.id AND p."nationalTeamId" IS NULL`;
    await store.markCurrentSeasons();
    return { matches: matches.length, players: lastSquad.size, goals: goalRows.length, honours: honours.length };
  });
}

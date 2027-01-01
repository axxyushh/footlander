import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { DatabaseSync } from "node:sqlite";
import { XzReadableStream } from "xz-decompress";
import type { EventType, FixtureStatus, PositionGroup, Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { competitionFor, type CompetitionDef } from "../providers/competitions";
import { announce } from "../notifications/notify";
import { countryCode } from "./countries";
import { download, fileSize, sha256File } from "./files";
import { reconcileSeasons } from "./reconcile";
import { dropRepeats, shotX, WRONG_END } from "./shots";
import { chunk, IngestStore, seasonLabel, type FixtureRecord, type PlayerRecord, type TeamRecord } from "./store";

const BASE = "https://github.com/fm-devlab/11footy-dataset/releases/latest/download";
const CLUB_FILES = [
  "england.premier-league",
  "spain.la-liga",
  "germany.bundesliga",
  "italy.serie-a",
  "france.ligue-1",
  "european-cups.champions-league",
] as const;

export interface ElevenfootyOptions {
  /** First season (start year) to load lineups, events, shots and team statistics for. */
  detailSince: number;
  refresh?: boolean;
  /** Reload match detail even when the result has not changed. */
  force?: boolean;
  files?: readonly string[];
}

type Row = Record<string, string | number | null>;

const num = (v: Row[string] | undefined) => (typeof v === "number" ? v : null);
const str = (v: Row[string] | undefined) => (typeof v === "string" && v !== "" ? v : null);

async function openPart(part: string, refresh: boolean, sums: Map<string, string>, store: IngestStore): Promise<DatabaseSync> {
  const name = `${part}.db.xz`;
  const packed = await download(`${BASE}/${name}`, `11footy/${name}`, refresh);
  const digest = await sha256File(packed);
  if (sums.get(name) !== digest) throw new Error(`Checksum mismatch for ${name}. Delete .data/11footy and retry.`);
  await store.snapshot(name, `${BASE}/${name}`, digest, await fileSize(packed));
  const unpacked = packed.replace(/\.xz$/, "");
  const marker = `${unpacked}.${digest.slice(0, 12)}`;
  if (!existsSync(marker)) {
    const source = Readable.toWeb(createReadStream(packed)) as unknown as ReadableStream<Uint8Array>;
    const plain = new XzReadableStream(source) as unknown as Parameters<typeof Readable.fromWeb>[0];
    await pipeline(Readable.fromWeb(plain), createWriteStream(marker));
  }
  const sqlite = new DatabaseSync(marker);
  // The release ships without secondary indexes. This is our own unpacked copy, so add the ones we query by.
  for (const table of ["match_events", "match_players", "player_match_statistics", "shots", "match_team_statistics", "match_officials"]) {
    if (sqlite.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table)) {
      sqlite.exec(`create index if not exists fl_${table}_match on ${table} (match_id)`);
    }
  }
  return sqlite;
}

const POSITIONS: Record<string, string> = {
  G: "Goalkeeper", LB: "Left-back", RB: "Right-back", CD: "Centre-back", "CD-L": "Centre-back", "CD-R": "Centre-back", SW: "Sweeper",
  DM: "Defensive midfield", CM: "Central midfield", "CM-L": "Central midfield", "CM-R": "Central midfield", RCM: "Central midfield",
  LM: "Left midfield", RM: "Right midfield", AM: "Attacking midfield", "AM-L": "Attacking midfield", "AM-R": "Attacking midfield",
  LF: "Left wing", RF: "Right wing", F: "Striker", CF: "Striker", "CF-L": "Striker", "CF-R": "Striker", RCF: "Striker",
};

const GROUPS: Record<string, PositionGroup> = {
  goalkeeper: "GOALKEEPER", defender: "DEFENDER", midfielder: "MIDFIELDER", forward: "FORWARD",
};

const EVENTS: Record<string, EventType> = {
  goal: "GOAL", penalty_goal: "PENALTY_GOAL", own_goal: "OWN_GOAL", penalty_missed: "PENALTY_MISSED", penalty_saved: "PENALTY_MISSED",
  yellow_card: "YELLOW_CARD", second_yellow_card: "SECOND_YELLOW", red_card: "RED_CARD", substitution: "SUBSTITUTION", var_decision: "VAR",
  half_time: "PERIOD", full_time: "PERIOD", extra_time_start: "PERIOD", extra_time_end: "PERIOD", shootout_start: "PERIOD",
};

const PERIOD_TEXT: Record<string, string> = {
  half_time: "Half-time", full_time: "Full-time", extra_time_start: "Extra time begins", extra_time_end: "Extra time ends", shootout_start: "Penalty shootout begins",
};

function competitionsIn(sqlite: DatabaseSync): { def: CompetitionDef; id: number }[] {
  return (sqlite.prepare("select competition_id, code from competitions").all() as Row[]).flatMap((r) => {
    const def = competitionFor("11footy", String(r.code));
    return def ? [{ def, id: Number(r.competition_id) }] : [];
  });
}

const YOUTH = /\bU-?\d{2}\b|Olympic| B$|3rd Place|Winner|Group [A-L]|Loser/i;

/** Spells at a club: consecutive appearances for the same team, from every club file together. */
interface Spell {
  player: number;
  team: number;
  from: string;
  to: string;
}

export async function ingestElevenfooty(options: ElevenfootyOptions): Promise<Record<string, number>> {
  const store = new IngestStore("11footy");
  const sumsFile = await download(`${BASE}/SHA256SUMS`, "11footy/SHA256SUMS", options.refresh ?? false);
  const sums = new Map((await readFile(sumsFile, "utf8")).split("\n").filter(Boolean).map((l) => l.split(/\s+/) as [string, string]).map(([h, f]) => [f.replace(/^\*/, ""), h]));
  const open = (part: string) => openPart(part, options.refresh ?? false, sums, store);

  const people = await open("players");
  const builtAt = new Date(String((people.prepare("select built_at from format_version").get() as Row).built_at));

  return store.run(
    "bulk",
    async () => {
      const files = options.files ?? [...CLUB_FILES, "nations"];
      const databases = new Map<string, DatabaseSync>();
      for (const f of files) databases.set(f, await open(f));

      // Which players appear anywhere we load, and which country they have represented.
      const wanted = new Set<number>();
      const nationOf = new Map<number, { team: number; at: string }>();
      const spells: Spell[] = [];
      const positionVotes = new Map<number, Map<string, number>>();
      const shirts = new Map<string, { number: number; at: string }>();
      for (const [file, sqlite] of databases) {
        const comps = competitionsIn(sqlite).map((c) => c.id);
        const list = comps.join(",") || "0";
        for (const r of sqlite
          .prepare(
            `select distinct p.player_id from player_season_totals p join seasons s using(season_id) where s.competition_id in (${list}) and p.appearances > 0
             union select distinct p.player_id from match_players p join matches m using(match_id) join seasons s using(season_id) where s.competition_id in (${list}) and s.season >= ${options.detailSince}
             union select distinct e.player_id from match_events e join matches m using(match_id) join seasons s using(season_id) where s.competition_id in (${list}) and e.player_id is not null and e.kind in ('goal','penalty_goal','own_goal')`,
          )
          .iterate() as Iterable<Row>) {
          wanted.add(Number(r.player_id));
        }
        if (file === "nations") {
          for (const r of sqlite
            .prepare(
              `select p.player_id, p.team_id, t.name, max(m.local_date) at from match_players p join matches m using(match_id) join teams t using(team_id)
               where t.kind = 'nation' and (p.started = 1 or p.minute_on is not null) group by 1, 2`,
            )
            .iterate() as Iterable<Row>) {
            if (YOUTH.test(String(r.name))) continue;
            const at = String(r.at);
            const prev = nationOf.get(Number(r.player_id));
            if (!prev || prev.at < at) nationOf.set(Number(r.player_id), { team: Number(r.team_id), at });
          }
        } else {
          for (const r of sqlite
            .prepare(
              `select p.player_id, p.team_id, m.season_id, min(m.local_date) a, max(m.local_date) b from match_players p join matches m using(match_id)
               where m.status = 'played' group by 1, 2, 3`,
            )
            .iterate() as Iterable<Row>) {
            spells.push({ player: Number(r.player_id), team: Number(r.team_id), from: String(r.a), to: String(r.b) });
          }
          for (const r of sqlite.prepare("select player_id, team_id, shirt_number, to_date from squad_memberships where shirt_number is not null").iterate() as Iterable<Row>) {
            const key = `${r.player_id}:${r.team_id}`;
            const at = str(r.to_date) ?? "9999";
            if ((shirts.get(key)?.at ?? "") <= at) shirts.set(key, { number: Number(r.shirt_number), at });
          }
        }
        for (const r of sqlite
          .prepare("select player_id, position_code, count(*) n from match_players where started = 1 and position_code is not null group by 1, 2")
          .iterate() as Iterable<Row>) {
          const label = POSITIONS[String(r.position_code)];
          if (!label) continue;
          const votes = positionVotes.get(Number(r.player_id)) ?? new Map<string, number>();
          votes.set(label, (votes.get(label) ?? 0) + Number(r.n));
          positionVotes.set(Number(r.player_id), votes);
        }
      }

      // Teams: every club in the loaded matches, plus countries that loaded players represent.
      const teamRecords = new Map<string, TeamRecord>();
      const nationIds = new Set([...nationOf.values()].map((n) => n.team));
      for (const sqlite of databases.values()) {
        const list = competitionsIn(sqlite).map((c) => c.id).join(",") || "0";
        const rows = sqlite
          .prepare(
            `select t.*, v.name venue, v.capacity, (t.team_id in (select home_team_id from matches m join seasons s using(season_id) where s.competition_id in (${list})
               union select away_team_id from matches m join seasons s using(season_id) where s.competition_id in (${list}))) used
             from teams t left join (select home_team_id, venue_id, max(local_date) from matches where venue_id is not null and neutral_venue = 0 and status = 'played' group by 1) hv on hv.home_team_id = t.team_id
             left join venues v on v.venue_id = hv.venue_id`,
          )
          .all() as Row[];
        for (const t of rows) {
          const name = String(t.name);
          const national = t.kind === "nation";
          if (YOUTH.test(name) && national) continue;
          if (!t.used && !(national && nationIds.has(Number(t.team_id)))) continue;
          teamRecords.set(String(t.team_id), {
            externalId: String(t.team_id),
            name,
            shortName: str(t.short_name),
            kind: national ? "NATIONAL" : "CLUB",
            gender: "MEN",
            country: national ? name : str(t.country),
            countryCode: countryCode(national ? name : str(t.country)),
            city: national ? null : str(t.city),
            foundedYear: num(t.founded_year),
            stadium: national ? null : str(t.venue),
            stadiumCapacity: national ? null : num(t.capacity),
            colour: str(t.colour),
            altColour: str(t.alternate_colour),
          });
        }
      }
      const teams = await store.teams([...teamRecords.values()]);

      const grounds = [...teamRecords.values()].filter((t) => t.stadium).map((t) => ({ id: teams.get(t.externalId), stadium: t.stadium, capacity: t.stadiumCapacity }));
      await db.$executeRaw`UPDATE "Team" t SET stadium = x.stadium, "stadiumCapacity" = x.capacity FROM jsonb_to_recordset(${JSON.stringify(grounds)}::jsonb) AS x(id int, stadium text, capacity int) WHERE t.id = x.id AND t."sourceKey" = '11footy'`;

      // Players.
      const playerRecords: PlayerRecord[] = [];
      const current = new Map<string, { team: number; asOf: string | null }>();
      for (const p of people.prepare("select * from players").iterate() as Iterable<Row>) {
        const id = Number(p.player_id);
        if (!wanted.has(id)) continue;
        const nation = nationOf.get(id);
        const country = nation ? teamRecords.get(String(nation.team))?.name : null;
        const votes = [...(positionVotes.get(id) ?? [])].sort((a, b) => b[1] - a[1]);
        const total = votes.reduce((s, [, n]) => s + n, 0);
        playerRecords.push({
          externalId: String(id),
          fullName: String(p.name),
          shortName: str(p.short_name),
          gender: "MEN",
          birthDate: str(p.birth_date),
          nationality: country,
          nationalityCode: countryCode(country),
          positionGroup: GROUPS[String(p.usual_position_group)] ?? null,
          primaryPosition: votes[0]?.[0] ?? null,
          otherPositions: votes.slice(1, 3).filter(([, n]) => n / total >= 0.12).map(([label]) => label),
        });
        if (p.current_team_id !== null) current.set(String(id), { team: Number(p.current_team_id), asOf: str(p.team_as_of) });
      }
      const players = await store.playersFrom(playerRecords);
      const P = (v: Row[string] | undefined) => (v === null || v === undefined ? null : (players.get(String(v)) ?? null));
      const T = (v: Row[string] | undefined) => (v === null || v === undefined ? null : (teams.get(String(v)) ?? null));

      // Current club, shirt and national team change over time, so they are refreshed on every run.
      const facts = playerRecords.map((r) => {
        const now = current.get(r.externalId);
        const nation = nationOf.get(Number(r.externalId));
        return {
          id: players.get(r.externalId)!,
          team: now ? (T(now.team) ?? null) : null,
          asOf: now?.asOf ?? null,
          shirt: now ? (shirts.get(`${r.externalId}:${now.team}`)?.number ?? null) : null,
          nation: nation ? T(nation.team) : null,
        };
      });
      for (const part of chunk(facts, 5_000)) {
        await db.$executeRaw`
          UPDATE "Player" p SET "nationalTeamId" = coalesce(x.nation, p."nationalTeamId"), "updatedAt" = now(),
                 "currentTeamId" = CASE WHEN x.newer THEN x.team ELSE p."currentTeamId" END,
                 "currentTeamAsOf" = CASE WHEN x.newer THEN x."asOf"::date ELSE p."currentTeamAsOf" END,
                 "shirtNumber" = CASE WHEN x.newer THEN x.shirt ELSE p."shirtNumber" END
          FROM (
            SELECT r.*, q."currentTeamAsOf" IS NULL OR coalesce(r."asOf"::date >= q."currentTeamAsOf", false) AS newer
            FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb) AS r(id int, team int, "asOf" text, shirt int, nation int) JOIN "Player" q ON q.id = r.id
          ) x
          WHERE p.id = x.id AND (p."nationalTeamId" IS DISTINCT FROM coalesce(x.nation, p."nationalTeamId")
            OR (x.newer AND (p."currentTeamId", p."shirtNumber", p."currentTeamAsOf") IS DISTINCT FROM (x.team, x.shirt, x."asOf"::date)))`;
      }

      const totals = { fixtures: 0, goals: 0, playerSeasons: 0, detailed: 0 };
      for (const [file, sqlite] of databases) {
        for (const { def, id } of competitionsIn(sqlite)) {
          const stats = await loadCompetition(store, sqlite, def, id, options, P, T);
          totals.fixtures += stats.fixtures;
          totals.goals += stats.goals;
          totals.playerSeasons += stats.playerSeasons;
          totals.detailed += stats.detailed;
          store.log.info({ file, competition: def.slug, ...stats }, "competition loaded");
        }
      }
      await writeSpells(spells, P, T);
      await store.markCurrentSeasons();
      for (const sqlite of databases.values()) sqlite.close();
      return { players: playerRecords.length, teams: teamRecords.size, ...totals };
    },
    builtAt,
  );
}

type Lookup = (v: Row[string] | undefined) => number | null;

async function loadCompetition(store: IngestStore, sqlite: DatabaseSync, def: CompetitionDef, externalId: number, options: ElevenfootyOptions, P: Lookup, T: Lookup) {
  const competitionId = await store.competition(def);
  const seasons = (sqlite.prepare("select * from seasons where competition_id = ? order by season").all(externalId) as Row[]).filter(
    // The release files a few qualifiers under odd World Cup years. The finals are only ever 1930 + 4n.
    (s) => def.slug !== "world-cup" || (Number(s.season) - 1930) % 4 === 0,
  );
  const seasonId = new Map<number, number>();
  for (const s of seasons) {
    const year = Number(s.season);
    seasonId.set(
      Number(s.season_id),
      await store.season(competitionId, def.kind, year, {
        label: def.slug === "nations-league" ? String(s.name).replace("-", "/") : seasonLabel(def.kind, year),
        startDate: s.first_match_on ? new Date(String(s.first_match_on)) : null,
        endDate: s.last_match_on ? new Date(String(s.last_match_on)) : null,
      }),
    );
  }
  const seasonList = [...seasonId.keys()].join(",") || "0";
  const yearOf = new Map(seasons.map((s) => [Number(s.season_id), Number(s.season)]));

  // Fixtures, all seasons.
  const records: FixtureRecord[] = [];
  const matchSeason = new Map<string, number>();
  for (const m of sqlite
    .prepare(
      `select m.*, v.name venue, r.name referee from matches m left join venues v using(venue_id)
       left join match_officials o on o.match_id = m.match_id and o.role = 'referee' left join referees r on r.referee_id = o.referee_id
       where m.season_id in (${seasonList}) group by m.match_id`,
    )
    .iterate() as Iterable<Row>) {
    const home = T(m.home_team_id);
    const away = T(m.away_team_id);
    if (home === null || away === null) continue;
    const status: Record<string, FixtureStatus> = { played: "FINISHED", scheduled: "SCHEDULED", postponed: "POSTPONED", cancelled: "CANCELLED", abandoned: "CANCELLED" };
    matchSeason.set(String(m.match_id), Number(m.season_id));
    records.push({
      externalId: String(m.match_id),
      competitionId,
      seasonId: seasonId.get(Number(m.season_id))!,
      kickoffAt: new Date(str(m.kickoff_utc) ?? `${m.local_date}T12:00:00Z`),
      kickoffExact: m.kickoff_precision === "minute",
      status: status[String(m.status)] ?? "CANCELLED",
      homeTeamId: home,
      awayTeamId: away,
      homeGoals: num(m.home_goals),
      awayGoals: num(m.away_goals),
      homeHalfTime: num(m.home_goals_half_time),
      awayHalfTime: num(m.away_goals_half_time),
      homePens: num(m.shootout_home_goals),
      awayPens: num(m.shootout_away_goals),
      stage: str(m.stage),
      groupName: str(m.group_name),
      matchday: num(m.matchday),
      venue: str(m.venue),
      attendance: num(m.attendance),
      referee: str(m.referee),
    });
  }
  const { ids, changed } = await store.fixtures(records);
  const target = records.filter((r) => r.status === "FINISHED" && (options.force || changed.has(ids.get(r.externalId)!)));

  const playerSeasons = await loadPlayerSeasons(sqlite, seasonId, yearOf, seasonList, P, T);
  await loadStandings(sqlite, seasonId, seasonList, T);

  let goals = 0;
  let detailed = 0;
  for (const part of chunk(target, 300)) {
    const withDetail = part.filter((r) => yearOf.get(matchSeason.get(r.externalId)!)! >= options.detailSince);
    goals += await loadGoals(sqlite, part, ids, P, T);
    if (withDetail.length) {
      await loadDetail(sqlite, withDetail, ids, P, T);
      detailed += withDetail.length;
    }
  }
  await reconcileSeasons([...seasonId.values()]);
  return { fixtures: records.length, goals, playerSeasons, detailed };
}

/** Goals come from exactly one layer per match: corrections, then the summary, then play-by-play. */
const GOAL_LAYER = `(select case when sum(g.layer = 'correction') > 0 then 'correction' when sum(g.layer = 'summary') > 0 then 'summary' else 'play_by_play' end
  from match_events g where g.match_id = e.match_id and g.kind in ('goal', 'penalty_goal', 'own_goal'))`;

async function loadGoals(sqlite: DatabaseSync, part: FixtureRecord[], ids: Map<string, number>, P: Lookup, T: Lookup): Promise<number> {
  const byExternal = new Map(part.map((r) => [r.externalId, r]));
  const rows = sqlite
    .prepare(
      `select e.*, s.x_m, s.y_m, e.match_id in (${WRONG_END}) wrong_end, s.xg, s.body_part, s.situation from match_events e left join shots s on s.shot_id = e.shot_id
       where e.match_id in (${part.map((r) => r.externalId).join(",")}) and e.kind in ('goal', 'penalty_goal', 'own_goal') and e.layer = ${GOAL_LAYER}
       order by e.match_id, e.sequence`,
    )
    .all() as Row[];
  const data: Prisma.GoalCreateManyInput[] = [];
  for (const g of rows) {
    const f = byExternal.get(String(g.match_id))!;
    const own = g.kind === "own_goal";
    const side = T(g.team_id);
    // The source files an own goal under the player's own team. The goal belongs to the opponent.
    const teamId = own ? (side === f.homeTeamId ? f.awayTeamId : f.homeTeamId) : side;
    const scorerId = P(g.player_id);
    if (teamId === null || scorerId === null) continue;
    data.push({
      fixtureId: ids.get(f.externalId)!,
      dedupeKey: `11footy:${g.event_id}`,
      competitionId: f.competitionId,
      seasonId: f.seasonId,
      teamId,
      scorerId,
      scorerName: "",
      assisterId: own ? null : P(g.related_player_id),
      minute: num(g.minute),
      addedMinute: num(g.added_minute),
      type: own ? "Own goal" : g.kind === "penalty_goal" ? "Penalty" : goalType(str(g.situation) ?? str(g.detail), str(g.body_part)),
      isOwnGoal: own,
      bodyPart: str(g.body_part)?.replace("_", " ") ?? null,
      x: num(g.x_m) === null ? null : shotX(Number(g.x_m), num(g.xg), Boolean(g.wrong_end)),
      y: num(g.y_m),
      xg: num(g.xg),
      homeScore: num(g.score_home_after),
      awayScore: num(g.score_away_after),
      scoredOn: f.kickoffAt,
      sourceKey: "11footy",
    });
  }
  const names = new Map((await db.player.findMany({ where: { id: { in: [...new Set(data.map((d) => d.scorerId!))] } }, select: { id: true, fullName: true } })).map((p) => [p.id, p.fullName]));
  for (const d of data) d.scorerName = names.get(d.scorerId!) ?? "Unknown";
  await db.goal.deleteMany({ where: { fixtureId: { in: part.map((r) => ids.get(r.externalId)!) }, sourceKey: "11footy" } });
  for (const c of chunk(data)) await db.goal.createMany({ data: c, skipDuplicates: true });
  return data.length;
}

function goalType(situation: string | null, body: string | null): string {
  if (situation === "free_kick" || situation === "direct_free_kick") return "Free kick";
  if (body === "head" || situation === "header") return "Header";
  if (situation === "corner") return "From a corner";
  if (situation === "volley") return "Volley";
  return "Open play";
}

function pick(row: Row, keys: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [from, to] of Object.entries(keys)) {
    const v = row[from];
    if (typeof v === "number") out[to] = v;
  }
  return out;
}

const PLAYER_KEYS = {
  shots: "shots", shots_on_target: "shotsOnTarget", key_passes: "keyPasses", fouls_committed: "foulsCommitted",
  fouls_suffered: "foulsSuffered", penalties_taken: "penaltiesTaken", penalties_scored: "penaltiesScored",
};
const KEEPER_KEYS = { saves: "saves", goals_conceded: "goalsConceded" };

async function loadPlayerSeasons(sqlite: DatabaseSync, seasonId: Map<number, number>, yearOf: Map<number, number>, seasonList: string, P: Lookup, T: Lookup): Promise<number> {
  // The source rates only shots it could locate. Below nine in ten, a season total would mislead.
  const covered = new Set(
    (sqlite
      .prepare(`select m.season_id from shots s join matches m using(match_id) where m.season_id in (${seasonList}) group by 1 having avg(s.xg is not null) >= 0.9`)
      .all() as Row[]).map((r) => Number(r.season_id)),
  );
  const xg = new Map<string, number>();
  const xa = new Map<string, number>();
  for (const [column, into] of [["player_id", xg], ["assist_player_id", xa]] as const) {
    for (const r of sqlite
      .prepare(`select m.season_id, s.team_id, s.${column} pid, sum(s.xg) v from shots s join matches m using(match_id) where m.season_id in (${[...covered].join(",") || 0}) and s.${column} is not null group by 1, 2, 3`)
      .iterate() as Iterable<Row>) {
      into.set(`${r.season_id}:${r.team_id}:${r.pid}`, Number(r.v));
    }
  }
  const keepers = new Map<string, number>();
  for (const r of sqlite
    .prepare(
      `select m.season_id, p.team_id, p.player_id, sum(case when p.minutes_played >= 60 and (case when p.team_id = m.home_team_id then m.away_goals else m.home_goals end) = 0 then 1 else 0 end) cs
       from match_players p join matches m using(match_id) where m.season_id in (${seasonList}) and p.started = 1 and p.position_group = 'goalkeeper' group by 1, 2, 3`,
    )
    .iterate() as Iterable<Row>) {
    keepers.set(`${r.season_id}:${r.team_id}:${r.player_id}`, Number(r.cs));
  }
  const merged = new Map<string, Prisma.PlayerSeasonStatsCreateManyInput & { metrics: Record<string, number> }>();
  for (const r of sqlite.prepare(`select * from player_season_totals where season_id in (${seasonList}) and appearances > 0`).iterate() as Iterable<Row>) {
    const playerId = P(r.player_id);
    const teamId = T(r.team_id);
    if (playerId === null || teamId === null) continue;
    const season = Number(r.season_id);
    const ext = `${season}:${r.team_id}:${r.player_id}`;
    const isKeeper = keepers.has(ext);
    const metrics: Record<string, number> = { ...pick(r, PLAYER_KEYS), ...(isKeeper ? pick(r, KEEPER_KEYS) : {}) };
    if (isKeeper) metrics.cleanSheets = keepers.get(ext)!;
    if (covered.has(season)) {
      metrics.xg = Number((xg.get(ext) ?? 0).toFixed(3));
      metrics.xa = Number((xa.get(ext) ?? 0).toFixed(3));
    }
    const key = `${playerId}:${teamId}:${seasonId.get(season)}`;
    const prior = merged.get(key);
    if (prior) {
      // Two source IDs for one person: add their halves together.
      for (const k of ["appearances", "goals"] as const) prior[k] = (prior[k] ?? 0) + Number(r[k]);
      for (const [k, col] of [["starts", "starts"], ["minutes", "minutes"], ["assists", "assists"], ["yellowCards", "yellow_cards"], ["redCards", "red_cards"]] as const) {
        if (num(r[col]) !== null) prior[k] = (prior[k] ?? 0) + num(r[col])!;
      }
      for (const [k, v] of Object.entries(metrics)) prior.metrics[k] = (prior.metrics[k] ?? 0) + v;
      continue;
    }
    merged.set(key, {
      playerId,
      teamId,
      seasonId: seasonId.get(season)!,
      startYear: yearOf.get(season)!,
      appearances: Number(r.appearances),
      starts: num(r.starts),
      minutes: num(r.minutes),
      goals: Number(r.goals ?? 0),
      assists: num(r.assists),
      yellowCards: num(r.yellow_cards),
      redCards: num(r.red_cards),
      metrics,
      sourceKey: "11footy",
    });
  }
  // Upsert, so metrics another provider added to the same row survive. Rows that are gone are removed.
  const startedAt = new Date();
  await db.$transaction(
    async (tx) => {
      for (const part of chunk([...merged.values()], 2_000)) {
        await tx.$executeRaw`
          INSERT INTO "PlayerSeasonStats" ("playerId", "teamId", "seasonId", "startYear", appearances, starts, minutes, goals, assists, "yellowCards", "redCards", metrics, "sourceKey", "updatedAt")
          SELECT x."playerId", x."teamId", x."seasonId", x."startYear", x.appearances, x.starts, x.minutes, x.goals, x.assists, x."yellowCards", x."redCards", x.metrics, '11footy', ${startedAt}
          FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb) AS x("playerId" int, "teamId" int, "seasonId" int, "startYear" int, appearances int, starts int, minutes int, goals int, assists int, "yellowCards" int, "redCards" int, metrics jsonb)
          ON CONFLICT ("playerId", "teamId", "seasonId") DO UPDATE SET
            appearances = excluded.appearances, starts = excluded.starts, minutes = excluded.minutes, goals = excluded.goals, assists = excluded.assists,
            "yellowCards" = excluded."yellowCards", "redCards" = excluded."redCards", metrics = "PlayerSeasonStats".metrics || excluded.metrics, "sourceKey" = '11footy', "updatedAt" = excluded."updatedAt"`;
      }
      await tx.playerSeasonStats.deleteMany({ where: { seasonId: { in: [...seasonId.values()] }, sourceKey: "11footy", updatedAt: { lt: startedAt } } });
    },
    { timeout: 180_000 },
  );
  return merged.size;
}

async function loadStandings(sqlite: DatabaseSync, seasonId: Map<number, number>, seasonList: string, T: Lookup): Promise<void> {
  const rows = sqlite
    .prepare(
      `select s.*, t.shots, t.shots_on_target, t.corners, t.fouls, t.yellow_cards, t.red_cards, t.clean_sheets from standings s
       join (select season_id, coalesce(league_name, '') l, coalesce(group_name, '') g, max(after_matchday) d from standings group by 1, 2, 3) x
         on x.season_id = s.season_id and x.l = coalesce(s.league_name, '') and x.g = coalesce(s.group_name, '') and x.d = s.after_matchday
       left join team_season_totals t on t.season_id = s.season_id and t.team_id = s.team_id
       where s.season_id in (${seasonList})`,
    )
    .all() as Row[];
  const data = rows.flatMap((r) => {
    const teamId = T(r.team_id);
    if (teamId === null) return [];
    return [
      {
        teamId,
        seasonId: seasonId.get(Number(r.season_id))!,
        groupName: [str(r.league_name), str(r.group_name)].filter(Boolean).join(", "),
        position: num(r.position),
        played: Number(r.played),
        won: Number(r.won),
        drawn: Number(r.drawn),
        lost: Number(r.lost),
        goalsFor: Number(r.goals_for),
        goalsAgainst: Number(r.goals_against),
        points: Number(r.points),
        pointsDeducted: Number(r.points_deducted ?? 0),
        form: str(r.form_last_five),
        metrics: pick(r, { shots: "shots", shots_on_target: "shotsOnTarget", corners: "corners", fouls: "fouls", yellow_cards: "yellowCards", red_cards: "redCards", clean_sheets: "cleanSheets" }),
        sourceKey: "11footy",
      },
    ];
  });
  await db.$transaction(
    async (tx) => {
      await tx.teamSeason.deleteMany({ where: { seasonId: { in: [...seasonId.values()] }, sourceKey: "11footy" } });
      for (const part of chunk(data)) await tx.teamSeason.createMany({ data: part, skipDuplicates: true });
    },
    { timeout: 60_000 },
  );
}

const TEAM_KEYS = {
  possession_percent: "possession", shots: "shots", shots_on_target: "shotsOnTarget", shots_blocked: "shotsBlocked", corners: "corners", fouls: "fouls",
  offsides: "offsides", yellow_cards: "yellowCards", red_cards: "redCards", passes: "passes", accurate_passes: "passesCompleted", tackles: "tackles",
  interceptions: "interceptions", clearances: "clearances", saves: "saves",
};

async function loadDetail(sqlite: DatabaseSync, part: FixtureRecord[], ids: Map<string, number>, P: Lookup, T: Lookup): Promise<void> {
  const list = part.map((r) => r.externalId).join(",");
  const F = (v: Row[string] | undefined) => ids.get(String(v))!;

  const lineups = new Map<string, Prisma.PlayerMatchStatsCreateManyInput>();
  for (const r of sqlite
    .prepare(
      `select mp.*, s.goals, s.assists, s.yellow_cards, s.red_cards, s.shots, s.shots_on_target, s.key_passes, s.fouls_committed, s.fouls_suffered, s.saves, s.goals_conceded
       from match_players mp left join player_match_statistics s using(match_id, player_id) where mp.match_id in (${list})`,
    )
    .iterate() as Iterable<Row>) {
    const playerId = P(r.player_id);
    const teamId = T(r.team_id);
    if (playerId === null || teamId === null) continue;
    const started = r.started === 1;
    lineups.set(`${r.match_id}:${playerId}`, {
      fixtureId: F(r.match_id),
      playerId,
      teamId,
      started,
      onBench: !started,
      shirtNumber: num(r.shirt_number),
      position: POSITIONS[String(r.position_code)] ?? (started ? null : "Substitute"),
      gridSlot: num(r.formation_slot),
      minuteOn: started ? 0 : num(r.minute_on),
      minuteOff: num(r.minute_off),
      minutes: num(r.minutes_played),
      goals: Number(r.goals ?? 0),
      assists: num(r.assists),
      yellowCards: num(r.yellow_cards),
      redCards: num(r.red_cards),
      metrics: { ...pick(r, PLAYER_KEYS), ...(r.position_group === "goalkeeper" ? pick(r, KEEPER_KEYS) : {}) },
      sourceKey: "11footy",
    });
  }

  const events: Prisma.MatchEventCreateManyInput[] = [];
  for (const r of sqlite
    .prepare(
      `select e.* from match_events e where e.match_id in (${list}) and (
         (e.layer = 'summary' and e.kind not in ('goal', 'penalty_goal', 'own_goal')) or (e.kind in ('goal', 'penalty_goal', 'own_goal') and e.layer = ${GOAL_LAYER})) order by e.match_id, e.sequence`,
    )
    .iterate() as Iterable<Row>) {
    const type = EVENTS[String(r.kind)];
    if (!type) continue;
    events.push({
      fixtureId: F(r.match_id),
      dedupeKey: `11footy:${r.event_id}`,
      sequence: Number(r.sequence),
      type,
      minute: num(r.minute),
      addedMinute: num(r.added_minute),
      teamId: T(r.team_id),
      playerId: P(r.player_id),
      relatedPlayerId: P(r.related_player_id),
      detail: PERIOD_TEXT[String(r.kind)] ?? (type === "PENALTY_MISSED" ? (r.kind === "penalty_saved" ? "saved" : "missed") : str(r.detail)?.replace(/_/g, " ")),
      homeScore: num(r.score_home_after),
      awayScore: num(r.score_away_after),
      sourceKey: "11footy",
    });
  }

  // The official report wins; the live feed only fills in what the report does not count.
  const teamStats = new Map<string, { fixtureId: number; teamId: number; metrics: Record<string, number>; formation: string | null; sourceKey: string }>();
  for (const r of sqlite
    .prepare(
      `select s.*, h.formation from match_team_statistics s left join match_team_sheets h using(match_id, team_id) where s.match_id in (${list}) order by s.layer = 'report'`,
    )
    .iterate() as Iterable<Row>) {
    const teamId = T(r.team_id);
    if (teamId === null || (r.layer === "feed" && r.fouls === 0 && r.corners === 0)) continue;
    const key = `${r.match_id}:${teamId}`;
    const metrics = { ...(teamStats.get(key)?.metrics ?? {}), ...pick(r, TEAM_KEYS) };
    teamStats.set(key, { fixtureId: F(r.match_id), teamId, metrics, formation: str(r.formation), sourceKey: "11footy" });
  }

  const shots: Prisma.MatchActionCreateManyInput[] = [];
  for (const [i, r] of (sqlite.prepare(`select *, match_id in (${WRONG_END}) wrong_end from shots where match_id in (${list}) and x_m is not null order by match_id, period, minute`).all() as Row[]).entries()) {
    const teamId = T(r.team_id);
    if (teamId === null) continue;
    shots.push({
      fixtureId: F(r.match_id),
      teamId,
      playerId: P(r.player_id),
      recipientId: P(r.assist_player_id),
      type: "SHOT",
      sequence: i,
      minute: Number(r.minute ?? 0),
      x: shotX(Number(r.x_m), num(r.xg), Boolean(r.wrong_end)),
      y: Number(r.y_m),
      success: r.result === "goal",
      outcome: String(r.result).replace(/_/g, " "),
      detail: [r.situation, r.body_part].filter(Boolean).join(", ").replace(/_/g, " "),
      xg: num(r.xg),
      sourceKey: "11footy",
    });
  }

  const unique = dropRepeats(shots);
  const fixtureIds = part.map((r) => ids.get(r.externalId)!);
  const where = { fixtureId: { in: fixtureIds }, sourceKey: "11footy" };
  await db.$transaction(
    async (tx) => {
      // Lineup rows are unique per player, so a lower-priority provider's copy has to give way.
      await tx.playerMatchStats.deleteMany({ where: { fixtureId: { in: fixtureIds } } });
      await tx.fixtureTeamStats.deleteMany({ where: { fixtureId: { in: fixtureIds } } });
      await tx.matchEvent.deleteMany({ where: { fixtureId: { in: fixtureIds } } });
      await tx.matchAction.deleteMany({ where });
      for (const c of chunk([...lineups.values()], 2_000)) await tx.playerMatchStats.createMany({ data: c, skipDuplicates: true });
      for (const c of chunk(events, 2_000)) await tx.matchEvent.createMany({ data: c, skipDuplicates: true });
      await tx.fixtureTeamStats.createMany({ data: [...teamStats.values()], skipDuplicates: true });
      for (const c of chunk(unique, 2_000)) await tx.matchAction.createMany({ data: c });
      await tx.fixture.updateMany({ where: { id: { in: fixtureIds } }, data: { eventsSource: "11footy", statsSource: "11footy" } });
      const located = [...new Set(shots.map((s) => s.fixtureId))];
      await tx.fixture.updateMany({ where: { id: { in: located } }, data: { hasActions: true } });
    },
    { timeout: 180_000 },
  );
}

const DAY = 86_400_000;

/**
 * Club history and "club change" entries read from who a player appeared for. These are
 * observations, stored with status OBSERVED: no fee, type or signing date is implied.
 */
async function writeSpells(spells: Spell[], P: Lookup, T: Lookup): Promise<void> {
  const byPlayer = new Map<number, { team: number; from: string; to: string }[]>();
  for (const s of spells) {
    const player = P(s.player);
    const team = T(s.team);
    if (player === null || team === null) continue;
    byPlayer.set(player, [...(byPlayer.get(player) ?? []), { team, from: s.from, to: s.to }]);
  }
  const history: Prisma.PlayerTeamHistoryCreateManyInput[] = [];
  const moves: Prisma.TransferCreateManyInput[] = [];
  const latest = new Date(spells.reduce((max, s) => (s.to > max ? s.to : max), "1900-01-01"));
  for (const [playerId, list] of byPlayer) {
    list.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    const runs: { team: number; from: string; to: string }[] = [];
    for (const s of list) {
      const last = runs.at(-1);
      if (last?.team === s.team) {
        if (s.to > last.to) last.to = s.to;
      } else runs.push({ ...s });
    }
    for (const [i, r] of runs.entries()) {
      const ongoing = i === runs.length - 1 && latest.getTime() - Date.parse(r.to) < 120 * DAY;
      history.push({ playerId, teamId: r.team, fromDate: new Date(r.from), toDate: ongoing ? null : new Date(r.to), sourceKey: "11footy" });
      const prev = runs[i - 1];
      const gap = prev ? (Date.parse(r.from) - Date.parse(prev.to)) / DAY : Infinity;
      if (prev && gap >= 0 && gap <= 300 && r.from >= "2022-07-01") {
        moves.push({
          dedupeKey: `11footy:move:${playerId}:${prev.team}:${r.team}:${r.from}`,
          playerId,
          fromTeamId: prev.team,
          toTeamId: r.team,
          status: "OBSERVED",
          type: "UNKNOWN",
          date: new Date(r.from),
          note: "First named in a matchday squad on this date.",
          sourceKey: "footlander",
        });
      }
    }
  }
  await db.$transaction(
    async (tx) => {
      await tx.playerTeamHistory.deleteMany({ where: { sourceKey: "11footy" } });
      await tx.transfer.deleteMany({ where: { status: "OBSERVED" } });
      for (const c of chunk(history, 5_000)) await tx.playerTeamHistory.createMany({ data: c, skipDuplicates: true });
      for (const c of chunk(moves, 5_000)) await tx.transfer.createMany({ data: c, skipDuplicates: true });
    },
    { timeout: 180_000 },
  );
  await announceMoves(new Date(latest.getTime() - 30 * DAY));
}

/** Tells watchers about club changes from the last month. The dedupe key makes a rerun silent. */
async function announceMoves(since: Date): Promise<void> {
  const watched = await db.watchlistItem.findMany({ where: { entityType: { in: ["PLAYER", "TEAM"] } }, select: { entityType: true, entityId: true } });
  const ids = (type: string) => watched.filter((w) => w.entityType === type).map((w) => w.entityId);
  const moves = await db.transfer.findMany({
    where: { status: "OBSERVED", date: { gte: since }, OR: [{ playerId: { in: ids("PLAYER") } }, { toTeamId: { in: ids("TEAM") } }, { fromTeamId: { in: ids("TEAM") } }] },
    include: { player: true, fromTeam: true, toTeam: true },
  });
  for (const m of moves) {
    await announce(
      { type: "TRANSFER", dedupeKey: `transfer:${m.dedupeKey}`, title: `${m.player.shortName} is now at ${m.toTeam?.name}`, body: `Named in a matchday squad after leaving ${m.fromTeam?.name}.`, href: `/players/${m.player.slug}?tab=career` },
      [{ entityType: "PLAYER", entityId: m.playerId }, ...[m.toTeamId, m.fromTeamId].flatMap((t) => (t ? [{ entityType: "TEAM" as const, entityId: t }] : []))],
    );
  }
}

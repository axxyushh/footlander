import type { EventType, PositionGroup, Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { applySnapshot } from "../live/apply";
import { replaySnapshot, startReplay } from "../live/replay";
import type { CompetitionDef } from "../providers/competitions";
import { deriveSeasonTotals, deriveStandings } from "./derive";
import { chunk, IngestStore, type PlayerRecord } from "./store";

const LEAGUE: CompetitionDef = { slug: "demo-league", name: "Demo League", country: "Demoland", countryCode: null, gender: "MEN", kind: "LEAGUE", tier: 3, ids: { demo: "league" } };

// Invented names. None of these clubs or people exist.
const CLUBS = [
  ["Harbour Lanterns", "1F6F8B", "F2E8CF"], ["Mossgate Rovers", "3F7D20", "FFFFFF"], ["Copper Vale", "B5532C", "1D1D1D"], ["Northwick Tides", "22577A", "C7F9CC"],
  ["Saltmarsh Athletic", "6C584C", "F0EAD2"], ["Ember Hill", "9B2226", "E9D8A6"], ["Quarry Bridge", "4A4E69", "F2E9E4"], ["Larkfield Union", "7B2CBF", "FFD60A"],
] as const;
const FIRST = ["Tavo", "Brin", "Kesto", "Orrin", "Dax", "Milo", "Jory", "Pell", "Rook", "Sorrel", "Teo", "Ulric", "Vane", "Wick", "Yarrow", "Zeb", "Corin", "Ferro", "Hale"];
const LAST = ["Brackenmoor", "Quillhart", "Vossmere", "Tarnby", "Holloway-Fen", "Marrowdale", "Pikestone", "Ravensholt", "Skerryvore", "Thistlewood", "Underbank", "Wexcombe", "Yewdall", "Ashgrove", "Coldwater", "Dunmarrow", "Elderbrook", "Foxglove", "Greywether"];
const SHAPE: [PositionGroup, string, number][] = [["GOALKEEPER", "Goalkeeper", 2], ["DEFENDER", "Centre-back", 6], ["MIDFIELDER", "Central midfield", 6], ["FORWARD", "Striker", 4]];
const DAY = 86_400_000;

/** Small seeded generator, so the demo is identical on every machine. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Double round-robin by the circle method. */
export function roundRobin(teams: number): [number, number][][] {
  const ids = Array.from({ length: teams }, (_, i) => i);
  const rounds: [number, number][][] = [];
  for (let r = 0; r < teams - 1; r++) {
    rounds.push(Array.from({ length: teams / 2 }, (_, i) => (r + i) % 2 ? [ids[i]!, ids[teams - 1 - i]!] : [ids[teams - 1 - i]!, ids[i]!]));
    ids.splice(1, 0, ids.pop()!);
  }
  return [...rounds, ...rounds.map((x) => x.map(([a, b]): [number, number] => [b, a]))];
}

/**
 * Fictional league for trying the product without any data source, and for automated tests.
 * Every row is marked isDemo. It holds no pitch coordinates: those are never invented.
 */
export async function seedDemo(): Promise<Record<string, number>> {
  const store = new IngestStore("demo");
  await db.competition.deleteMany({ where: { slug: LEAGUE.slug } });
  await db.player.deleteMany({ where: { isDemo: true } });
  await db.team.deleteMany({ where: { isDemo: true } });
  await db.externalMapping.deleteMany({ where: { providerKey: "demo" } });
  return store.run("seed", async () => {
    const rand = random(1930);
    const competitionId = await store.competition(LEAGUE);
    const teams = await store.teams(CLUBS.map(([name, colour, altColour], i) => ({ externalId: `t${i}`, name, kind: "CLUB", gender: "MEN", country: "Demoland", city: name.split(" ")[0], colour, altColour, foundedYear: 1890 + i * 7, stadium: `${name.split(" ")[0]} Ground`, stadiumCapacity: 12_000 + i * 2_500 })));
    const T = (i: number) => teams.get(`t${i}`)!;
    const roster: (PlayerRecord & { club: number; shirt: number })[] = [];
    CLUBS.forEach((_, club) => {
      let shirt = 1;
      for (const [positionGroup, primaryPosition, count] of SHAPE) {
        for (let n = 0; n < count; n++) {
          const k = roster.length;
          roster.push({
            externalId: `p${k}`, fullName: `${FIRST[(k * 7 + club) % FIRST.length]} ${LAST[(k * 5 + Math.floor(k / LAST.length)) % LAST.length]}`, gender: "MEN", nationality: "Demoland", positionGroup, primaryPosition,
            birthDate: new Date(Date.UTC(1992 + Math.floor(rand() * 14), Math.floor(rand() * 12), 1 + Math.floor(rand() * 28))).toISOString().slice(0, 10), heightCm: 170 + Math.floor(rand() * 26), club, shirt: shirt++,
          });
        }
      }
    });
    const players = await store.playersFrom(roster);
    const P = (r: { externalId: string }) => players.get(r.externalId)!;
    const skill = roster.map(() => 0.4 + rand());
    for (const r of roster) await db.player.update({ where: { id: P(r) }, data: { currentTeamId: T(r.club), shirtNumber: r.shirt, currentTeamAsOf: new Date(), preferredFoot: rand() < 0.72 ? "Right" : "Left" } });

    const now = new Date();
    const thisYear = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    let lastFixture = 0;
    let matches = 0;
    for (const [index, year] of [thisYear - 1, thisYear].entries()) {
      const current = index === 1;
      const rounds = roundRobin(CLUBS.length);
      // The current season is placed around today: eight rounds played, six to come.
      const start = current ? now.getTime() - 8 * 7 * DAY + DAY : Date.UTC(year, 7, 12, 15);
      const seasonId = await store.season(competitionId, "LEAGUE", year, { startDate: new Date(start), endDate: new Date(start + 13 * 7 * DAY) });
      const records = rounds.flatMap((round, r) =>
        round.map(([h, a], i) => {
          const kickoffAt = new Date(start + r * 7 * DAY + i * 2 * 3600_000);
          const strength = (club: number) => roster.reduce((s, p, k) => (p.club === club && p.positionGroup === "FORWARD" ? s + skill[k]! : s), 0) / 4;
          const goals = (club: number, bonus: number) => [0.28, 0.6, 0.82, 0.93, 0.98].filter((t) => rand() * (0.7 + strength(club) * 0.35 + bonus) > t).length;
          const done = kickoffAt < now;
          return { h, a, externalId: `${year}:${h}:${a}`, competitionId, seasonId, kickoffAt, status: done ? ("FINISHED" as const) : ("SCHEDULED" as const), homeTeamId: T(h), awayTeamId: T(a), homeGoals: done ? goals(h, 0.12) : null, awayGoals: done ? goals(a, 0) : null, matchday: r + 1, venue: `${CLUBS[h]![0].split(" ")[0]} Ground` };
        }),
      );
      const { ids } = await store.fixtures(records.map(({ h: _h, a: _a, ...r }) => r));
      const events: Prisma.MatchEventCreateManyInput[] = [];
      const lineups: Prisma.PlayerMatchStatsCreateManyInput[] = [];
      const goalRows: Prisma.GoalCreateManyInput[] = [];
      const teamStats: Prisma.FixtureTeamStatsCreateManyInput[] = [];
      for (const r of records.filter((x) => x.status === "FINISHED")) {
        const fixtureId = ids.get(r.externalId)!;
        lastFixture = fixtureId;
        matches += 1;
        const line = new Map<number, Prisma.PlayerMatchStatsCreateManyInput & { metrics: Record<string, number>; goals: number; assists: number }>();
        const happenings: { minute: number; type: EventType; club: number; player: number; related?: number }[] = [];
        for (const club of [r.h, r.a]) {
          const squad = roster.map((p, k) => ({ p, k })).filter((x) => x.p.club === club);
          const pick = (g: PositionGroup, n: number) => squad.filter((x) => x.p.positionGroup === g).sort((x, y) => skill[y.k]! + rand() * 0.5 - (skill[x.k]! + rand() * 0.5)).slice(0, n);
          const eleven = [...pick("GOALKEEPER", 1), ...pick("DEFENDER", 4), ...pick("MIDFIELDER", 4), ...pick("FORWARD", 2)];
          const conceded = (club === r.h ? r.awayGoals : r.homeGoals) ?? 0;
          for (const { p, k } of squad) {
            const started = eleven.some((e) => e.k === k);
            const keeper = p.positionGroup === "GOALKEEPER";
            line.set(k, {
              fixtureId, playerId: P(p), teamId: T(club), started, onBench: !started, shirtNumber: p.shirt, position: p.primaryPosition, minuteOn: started ? 0 : null, minutes: started ? 90 : null, goals: 0, assists: 0, yellowCards: 0, redCards: 0, sourceKey: "demo",
              metrics: started ? { shots: keeper ? 0 : Math.floor(rand() * (p.positionGroup === "FORWARD" ? 4 : 2)), keyPasses: keeper ? 0 : Math.floor(rand() * 3), passes: 20 + Math.floor(rand() * 45), tackles: keeper ? 0 : Math.floor(rand() * 4), ...(keeper ? { saves: Math.floor(rand() * 6), goalsConceded: conceded, cleanSheets: conceded === 0 ? 1 : 0 } : {}) } : {},
            });
          }
          const outfield = eleven.filter((e) => e.p.positionGroup !== "GOALKEEPER");
          const weighted = (list: typeof outfield) => list.map((x) => ({ x, w: rand() * skill[x.k]! * (x.p.positionGroup === "FORWARD" ? 2.4 : x.p.positionGroup === "MIDFIELDER" ? 1.3 : 0.5) })).sort((a, b) => b.w - a.w)[0]!.x.k;
          for (let g = 0; g < ((club === r.h ? r.homeGoals : r.awayGoals) ?? 0); g++) {
            const scorer = weighted(outfield);
            happenings.push({ minute: 1 + Math.floor(rand() * 90), type: "GOAL", club, player: scorer, related: rand() < 0.7 ? weighted(outfield.filter((x) => x.k !== scorer)) : undefined });
          }
          if (rand() < 0.55) happenings.push({ minute: 20 + Math.floor(rand() * 70), type: "YELLOW_CARD", club, player: outfield[Math.floor(rand() * outfield.length)]!.k });
        }
        happenings.sort((a, b) => a.minute - b.minute);
        const score = { home: 0, away: 0 };
        for (const [i, e] of happenings.entries()) {
          const l = line.get(e.player)!;
          if (e.type === "GOAL") {
            if (e.club === r.h) score.home += 1;
            else score.away += 1;
            l.goals += 1;
            l.metrics.shots = Math.max(l.metrics.shots ?? 0, l.goals);
            if (e.related !== undefined) line.get(e.related)!.assists += 1;
            goalRows.push({ fixtureId, dedupeKey: `demo:${i}`, competitionId, seasonId, teamId: T(e.club), scorerId: P(roster[e.player]!), scorerName: roster[e.player]!.fullName, assisterId: e.related === undefined ? null : P(roster[e.related]!), minute: e.minute, type: "Open play", homeScore: score.home, awayScore: score.away, scoredOn: r.kickoffAt, sourceKey: "demo" });
          } else l.yellowCards = (l.yellowCards ?? 0) + 1;
          events.push({ fixtureId, dedupeKey: `demo:${i}`, sequence: i + 1, type: e.type, minute: e.minute, teamId: T(e.club), playerId: P(roster[e.player]!), relatedPlayerId: e.related === undefined ? null : P(roster[e.related]!), ...(e.type === "GOAL" ? { homeScore: score.home, awayScore: score.away } : {}), sourceKey: "demo" });
        }
        lineups.push(...line.values());
        for (const club of [r.h, r.a]) {
          const mine = [...line.entries()].filter(([k]) => roster[k]!.club === club).map(([, l]) => l.metrics);
          const sum = (key: string) => mine.reduce((s, m) => s + (m[key] ?? 0), 0);
          teamStats.push({ fixtureId, teamId: T(club), formation: "4-4-2", metrics: { shots: sum("shots"), passes: sum("passes"), tackles: sum("tackles") }, sourceKey: "demo" });
        }
      }
      for (const c of chunk(lineups)) await db.playerMatchStats.createMany({ data: c });
      await db.matchEvent.createMany({ data: events });
      await db.goal.createMany({ data: goalRows });
      await db.fixtureTeamStats.createMany({ data: teamStats });
      await db.fixture.updateMany({ where: { id: { in: [...ids.values()] }, status: "FINISHED" }, data: { eventsSource: "demo", statsSource: "demo" } });
      await deriveSeasonTotals(seasonId, "demo");
      await deriveStandings(seasonId, "demo");
    }

    const forwards = roster.filter((r) => r.positionGroup === "FORWARD");
    await db.transfer.createMany({
      data: forwards.slice(0, 12).map((p, i) => ({
        dedupeKey: `demo:${i}`, playerId: P(p), fromTeamId: T((p.club + 3) % CLUBS.length), toTeamId: i % 4 === 3 ? T((p.club + 1) % CLUBS.length) : T(p.club), status: i % 4 === 3 ? "RUMOUR" : "CONFIRMED", type: i % 4 === 3 ? "UNKNOWN" : (["PERMANENT", "LOAN", "FREE"] as const)[i % 3]!,
        date: new Date(now.getTime() - (20 + i * 9) * DAY), feeAmount: i % 4 !== 3 && i % 3 === 0 ? 4_000_000 + i * 1_500_000 : null, feeCurrency: "EUR", loanUntil: i % 4 !== 3 && i % 3 === 1 ? new Date(now.getTime() + 180 * DAY) : null, isDemo: true, sourceKey: "demo",
      })),
    });
    await db.marketValue.createMany({ data: forwards.flatMap((p, i) => [3, 2, 1, 0].map((back) => ({ playerId: P(p), date: new Date(Date.UTC(thisYear - back, 6, 1)), amount: Math.round((1 + rand() * 0.6) * (4 - back) * (i + 3)) * 250_000, isDemo: true, sourceKey: "demo" }))) });
    await store.markCurrentSeasons();

    // One match part-way through a replay, so the live pages have something to show.
    const replay = await startReplay(lastFixture);
    const snapshot = await replaySnapshot(replay, 62);
    if (snapshot) await applySnapshot(snapshot, "demo");
    return { teams: CLUBS.length, players: roster.length, matches, replay };
  });
}

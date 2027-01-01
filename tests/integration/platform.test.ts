import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedDemo } from "@/server/ingest/demo";
import { IngestStore, type PlayerRecord } from "@/server/ingest/store";
import { applySnapshot } from "@/server/live/apply";
import { replaySnapshot, startReplay } from "@/server/live/replay";
import { scoreFixture, scoreGameweek } from "@/server/fantasy/scoring";
import { setupFantasyGame } from "@/server/fantasy/setup";
import { call } from "./helpers";

let fixtureId = 0;

beforeAll(async () => {
  const tables = await db.$queryRaw<{ name: string }[]>`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(", ")} RESTART IDENTITY CASCADE`);
  await IngestStore.registerProviders();
  await seedDemo();
  await setupFantasyGame("demo-league");
  await signIn("reader");
  fixtureId = (await db.fixture.findFirstOrThrow({ where: { status: "FINISHED", isReplay: false, homeGoals: { gt: 0 } }, orderBy: { kickoffAt: "desc" } })).id;
});

describe("accounts", () => {
  it("keeps everything but live scores for members", async () => {
    const { GET: players } = await import("@/app/api/v1/players/route");
    const { GET: live } = await import("@/app/api/v1/fixtures/live/route");
    await signIn(null);
    expect((await call(players)).status).toBe(401);
    expect((await call(live)).status).toBe(200);
    await signIn("reader");
    const answer = await call(players);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
  });
  it("keeps one favourite club, always among those followed", async () => {
    const { PUT: favourite } = await import("@/app/api/v1/me/favourite-club/route");
    const { PUT: follow } = await import("@/app/api/v1/follows/route");
    const { myClubs } = await import("@/server/queries/my-clubs");
    const [a, b] = await db.team.findMany({ where: { kind: "CLUB" }, take: 2, orderBy: { id: "asc" } });
    await signIn("supporter");
    const mine = async () => (await myClubs(await db.user.findUniqueOrThrow({ where: { handle: "supporter" } }))).map((c) => [c.id, c.favourite]);
    for (const c of [a!, b!]) expect((await call(favourite, { method: "PUT", body: { clubId: c.id } })).status).toBe(200);
    expect(await mine()).toEqual([[b!.id, true], [a!.id, false]]);
    expect((await call(favourite, { method: "PUT", body: { clubId: 999999 } })).status).toBe(404);
    await call(follow, { method: "PUT", body: { targetType: "TEAM", targetId: String(b!.id), following: false } });
    expect(await mine()).toEqual([[a!.id, false]]);
    await signIn(null);
    expect((await call(favourite, { method: "PUT", body: { clubId: a!.id } })).status).toBe(401);
    await signIn("reader");
  });
});

describe("database", () => {
  it("has the search extension and indexes", async () => {
    const rows = await db.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE indexname LIKE '%_trgm'`;
    expect(rows.map((r) => r.indexname).sort()).toEqual(["Player_searchName_trgm", "Team_searchName_trgm"]);
  });
  it("marks every demo row", async () => {
    expect(await db.player.count({ where: { isDemo: false } })).toBe(0);
    expect(await db.fixture.count({ where: { isDemo: false } })).toBe(0);
    expect(await db.transfer.count({ where: { isDemo: false } })).toBe(0);
  });
  it("holds no coordinates for demo matches", async () => expect(await db.matchAction.count()).toBe(0));
  it("adds up: season goals equal archived goals equal final scores", async () => {
    const season = await db.season.findFirstOrThrow({ where: { isCurrent: true } });
    const stats = await db.playerSeasonStats.aggregate({ where: { seasonId: season.id }, _sum: { goals: true } });
    const archive = await db.goal.count({ where: { seasonId: season.id } });
    const scores = await db.fixture.aggregate({ where: { seasonId: season.id, status: "FINISHED", isReplay: false }, _sum: { homeGoals: true, awayGoals: true } });
    expect(stats._sum.goals).toBe(archive);
    expect(archive).toBe(scores._sum.homeGoals! + scores._sum.awayGoals!);
  });
});

describe("ingestion", () => {
  const record = (over: Partial<PlayerRecord>): PlayerRecord => ({ externalId: "x1", fullName: "Test Person", gender: "MEN", birthDate: "1990-05-05", nationality: "England", ...over });
  it("creates once and maps the same external ID forever", async () => {
    const first = (await new IngestStore("fjelstul").playersFrom([record({})])).get("x1");
    const again = (await new IngestStore("fjelstul").playersFrom([record({ fullName: "Renamed Person" })])).get("x1");
    expect(again).toBe(first);
  });
  it("joins another provider's record and fills the gaps", async () => {
    const id = (await new IngestStore("statsbomb").playersFrom([record({ externalId: "sb", fullName: "Test Middle Person", heightCm: 181 })])).get("sb")!;
    const player = await db.player.findUniqueOrThrow({ where: { id } });
    expect(player).toMatchObject({ fullName: "Test Person", heightCm: 181 });
    expect(await db.externalMapping.count({ where: { entityType: "PLAYER", internalId: id } })).toBe(2);
  });
  it("queues a doubtful match for review instead of merging it", async () => {
    const id = (await new IngestStore("openfootball").playersFrom([record({ externalId: "of", birthDate: null, nationality: null })])).get("of")!;
    const candidate = await db.identityCandidate.findFirst({ where: { playerId: id } });
    expect(candidate?.reasons.join()).toMatch(/nationality unknown/);
  });
  it("never mixes demo and real people", async () => {
    const demo = await db.player.findFirstOrThrow({ where: { isDemo: true } });
    const id = (await new IngestStore("fjelstul").playersFrom([record({ externalId: "d", fullName: demo.fullName, birthDate: demo.birthDate!.toISOString().slice(0, 10), nationality: demo.nationality })])).get("d");
    expect(id).not.toBe(demo.id);
  });
  it("records a failed sync", async () => {
    await expect(new IngestStore("openfootball").run("broken", () => Promise.reject(new Error("feed down")))).rejects.toThrow("feed down");
    expect(await db.syncRun.findFirst({ where: { job: "broken" } })).toMatchObject({ status: "FAILED", error: expect.stringContaining("feed down") });
  });
});

describe("live pipeline", () => {
  it("plays a match through, ignoring repeats, late messages and reopening", async () => {
    const before = await db.goal.count();
    const id = await startReplay(fixtureId);
    const source = await db.fixture.findUniqueOrThrow({ where: { id: fixtureId } });
    const half = (await replaySnapshot(id, 45))!;
    const late = (await replaySnapshot(id, 30))!;
    const end = (await replaySnapshot(id, 91))!;
    const t = Date.now();
    const at = (s: typeof half, ms: number) => ({ ...s, observedAt: new Date(t + ms) });
    expect((await applySnapshot(at(half, 1_000), "demo")).verdict).toBe("apply");
    expect((await applySnapshot(at(half, 1_000), "demo")).verdict).toBe("stale");
    expect((await applySnapshot(at(late, 500), "demo")).verdict).toBe("stale");
    expect((await applySnapshot(at(end, 2_000), "demo")).verdict).toBe("apply");
    expect((await applySnapshot(at(half, 3_000), "demo")).verdict).toBe("finished");
    const done = await db.fixture.findUniqueOrThrow({ where: { id }, include: { events: true } });
    expect([done.status, done.homeGoals, done.awayGoals]).toEqual(["FINISHED", source.homeGoals, source.awayGoals]);
    expect(done.events.length).toBe(await db.matchEvent.count({ where: { fixtureId } }));
    expect(await db.goal.count()).toBe(before);
  });
  it("hides a goal the provider takes back", async () => {
    const id = await startReplay(fixtureId);
    const s = (await replaySnapshot(id, 90))!;
    await applySnapshot({ ...s, observedAt: new Date(Date.now() + 1_000) }, "demo");
    const goal = s.events!.find((e) => e.type === "GOAL")!;
    const result = await applySnapshot({ ...s, events: s.events!.filter((e) => e !== goal), observedAt: new Date(Date.now() + 2_000) }, "demo");
    expect(result.voided).toBe(1);
    const { GET } = await import("@/app/api/v1/fixtures/[id]/events/route");
    const { json } = await call(GET, { params: { id: String(id) } });
    expect(json.data).toHaveLength(s.events!.length - 1);
  });
  it("tells watchers once, and only those who chose this replay", async () => {
    const { ensureUser } = await import("@/server/auth/viewer");
    const { watch } = await import("@/server/queries/watchlist");
    const [a, b] = [await ensureUser("dev:watcher", "watcher"), await ensureUser("dev:teamfan", "teamfan")];
    const id = await startReplay(fixtureId);
    await watch(a.id, "FIXTURE", id);
    await watch(b.id, "TEAM", (await db.fixture.findUniqueOrThrow({ where: { id } })).homeTeamId);
    const s = (await replaySnapshot(id, 91))!;
    await applySnapshot({ ...s, observedAt: new Date(Date.now() + 1_000) }, "demo");
    await applySnapshot({ ...s, observedAt: new Date(Date.now() + 2_000) }, "demo");
    const mine = await db.notification.findMany({ where: { userId: a.id } });
    expect(mine.filter((n) => n.type === "FULL_TIME")).toHaveLength(1);
    expect(mine.filter((n) => n.type === "GOAL")).toHaveLength(s.homeGoals + s.awayGoals);
    expect(mine.every((n) => n.title.startsWith("Replay: "))).toBe(true);
    expect(await db.notification.count({ where: { userId: b.id } })).toBe(0);
  });
});

describe("public API", () => {
  it("lists, filters and paginates players", async () => {
    const { GET } = await import("@/app/api/v1/players/route");
    const { status, json, headers } = await call(GET, { path: "/api/v1/players?position=FORWARD&pageSize=5&sort=goals&gender=MEN" });
    expect(status).toBe(200);
    expect(json.data).toHaveLength(5);
    expect(json.meta).toMatchObject({ page: 1, pageSize: 5, total: 32, pageCount: 7 });
    const goals = json.data.map((p: { stats: { goals: number } }) => p.stats.goals);
    expect(goals).toEqual([...goals].sort((x, y) => y - x));
    expect(headers.get("cache-control")).toBe("private, no-store");
  });
  it("searches without accents or order mattering", async () => {
    const { searchPlayers, playerFilters } = await import("@/server/queries/players");
    const p = await db.player.findFirstOrThrow({ where: { isDemo: true } });
    const reversed = p.fullName.split(" ").reverse().join(" ").toUpperCase();
    expect((await searchPlayers(playerFilters.parse({ q: reversed }))).players.map((x) => x.id)).toContain(p.id);
    expect((await searchPlayers(playerFilters.parse({ q: "%_'; DROP" }))).total).toBe(0);
  });
  it("keeps season totals consistent with their rows", async () => {
    const { GET } = await import("@/app/api/v1/players/[id]/stats/route");
    const p = await db.playerSeasonStats.findFirstOrThrow({ where: { goals: { gt: 2 } } });
    const { json } = await call(GET, { params: { id: String(p.playerId) } });
    expect(json.data.totals.goals).toBe(json.data.rows.reduce((s: number, r: { goals: number }) => s + r.goals, 0));
    const one = await call(GET, { params: { id: String(p.playerId) }, path: `/x?season=${p.startYear}` });
    expect(new Set(one.json.data.rows.map((r: { startYear: number }) => r.startYear))).toEqual(new Set([p.startYear]));
  });
  it("answers bad input with 400 and missing records with 404", async () => {
    const { GET } = await import("@/app/api/v1/players/[id]/route");
    expect((await call(GET, { params: { id: "abc" } })).status).toBe(400);
    const missing = await call(GET, { params: { id: "99999999" } });
    expect([missing.status, missing.json.error.code]).toEqual([404, "not_found"]);
  });
  it("compares players and warns about mixed positions", async () => {
    const { POST } = await import("@/app/api/v1/compare/players/route");
    const [a, b] = await Promise.all((["GOALKEEPER", "FORWARD"] as const).map((positionGroup) => db.player.findFirstOrThrow({ where: { positionGroup, isDemo: true, seasonStats: { some: { minutes: { gt: 500 } } } } })));
    const { json } = await call(POST, { body: { playerIds: [a!.id, b!.id] } });
    expect(json.data.warnings.join()).toMatch(/Goalkeepers/);
    expect((await call(POST, { body: { playerIds: [a!.id, a!.id] } })).status).toBe(400);
  });
  it("reports health", async () => {
    const { GET } = await import("@/app/api/health/route");
    expect(await (await GET()).json()).toMatchObject({ status: "ok", database: "ok", redis: "not configured" });
  });
});

describe("authentication and authorisation", () => {
  it("needs a session, and our own origin", async () => {
    const { GET, POST } = { ...(await import("@/app/api/v1/watchlists/route")), ...(await import("@/app/api/v1/watchlists/items/route")) };
    await signIn(null);
    expect((await call(GET)).status).toBe(401);
    await signIn("ayush");
    expect((await call(GET)).status).toBe(200);
    const body = { entityType: "PLAYER", entityId: (await db.player.findFirstOrThrow()).id };
    expect((await call(POST, { body, origin: "https://evil.example" })).status).toBe(403);
    expect((await call(POST, { body })).status).toBe(201);
    expect((await call(POST, { body: { ...body, entityId: 99999999 } })).status).toBe(404);
    expect((await call(GET)).json.data.players).toHaveLength(1);
    await signIn("someone_else");
    expect((await call(GET)).json.data.players).toHaveLength(0);
  });
  it("ignores a user ID sent by the client", async () => {
    const { POST } = await import("@/app/api/v1/posts/route");
    const victim = await db.user.findUniqueOrThrow({ where: { handle: "ayush" } });
    await signIn("someone_else");
    const { json } = await call(POST, { body: { body: "Who wrote this then?", authorId: victim.id } });
    expect((await db.post.findUniqueOrThrow({ where: { id: json.data.id }, include: { author: true } })).author.handle).toBe("someone_else");
  });
  it("keeps moderation to moderators, and records what they do", async () => {
    const { POST: report } = await import("@/app/api/v1/reports/route");
    const { POST: act } = await import("@/app/api/v1/admin/reports/[id]/route");
    const post = await db.post.findFirstOrThrow({ where: { author: { handle: "someone_else" } } });
    await signIn("ayush");
    expect((await call(report, { body: { postId: post.id, reason: "Spam" } })).status).toBe(201);
    const { id } = await db.report.findFirstOrThrow({ where: { postId: post.id } });
    expect((await call(act, { params: { id }, body: { action: "hide" } })).status).toBe(403);
    await db.user.update({ where: { handle: "ayush" }, data: { role: "MODERATOR" } });
    expect((await call(act, { params: { id }, body: { action: "suspend" } })).status).toBe(200);
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).hiddenAt).not.toBeNull();
    expect(await db.auditLog.count({ where: { action: "moderation.suspend" } })).toBe(1);
    const { POST } = await import("@/app/api/v1/posts/route");
    await signIn("someone_else");
    expect((await call(POST, { body: { body: "Still here?" } })).status).toBe(403);
  });
});

describe("community", () => {
  it("stops duplicates and floods", async () => {
    const { POST } = await import("@/app/api/v1/posts/route");
    await signIn("chatty");
    expect((await call(POST, { body: { body: "First thoughts on the derby" } })).status).toBe(201);
    expect((await call(POST, { body: { body: "first thoughts on the DERBY" } })).status).toBe(400);
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await call(POST, { body: { body: `Another view, number ${i} of many` } })).status);
    expect(codes.at(-1)).toBe(429);
  });
  it("hides people from each other after a block", async () => {
    const { PUT } = await import("@/app/api/v1/blocks/route");
    const { GET } = await import("@/app/api/v1/posts/route");
    const chatty = await db.user.findUniqueOrThrow({ where: { handle: "chatty" } });
    await signIn("quiet");
    const count = async () => (await call(GET, { path: `/x?author=${chatty.id}` })).json.data.length;
    expect(await count()).toBeGreaterThan(0);
    await call(PUT, { method: "PUT", body: { userId: chatty.id, blocked: true } });
    expect(await count()).toBe(0);
  });
  it("closes predictions at kick-off and counts one vote per person", async () => {
    const { POST } = await import("@/app/api/v1/posts/route");
    const { PUT } = await import("@/app/api/v1/posts/[id]/vote/route");
    await signIn("pundit");
    expect((await call(POST, { body: { kind: "PREDICTION", body: "Easy", fixtureId, homePick: 9, awayPick: 0 } })).status).toBe(409);
    const next = await db.fixture.findFirstOrThrow({ where: { status: "SCHEDULED", isReplay: false }, orderBy: { kickoffAt: "asc" } });
    expect((await call(POST, { body: { kind: "PREDICTION", body: "Close one", fixtureId: next.id, homePick: 1, awayPick: 1 } })).status).toBe(201);
    const { json } = await call(POST, { body: { kind: "POLL", body: "Best club?", options: ["Ember Hill", "Copper Vale"] } });
    const options = await db.pollOption.findMany({ where: { postId: json.data.id } });
    for (const o of options) await call(PUT, { method: "PUT", params: { id: json.data.id }, body: { optionId: o.id } });
    expect(await db.pollVote.count({ where: { postId: json.data.id } })).toBe(1);
  });
});

describe("fantasy", () => {
  async function legalSquad(gameId: number) {
    // Regular starters, so the squad has something to score.
    const pool = await db.fantasyPlayer.findMany({ where: { gameId, player: { seasonStats: { some: { starts: { gte: 6 }, season: { isCurrent: true } } } } }, orderBy: { price: "asc" } });
    const clubs = new Map<number, number>();
    const need = { GOALKEEPER: 2, DEFENDER: 5, MIDFIELDER: 5, FORWARD: 3 };
    return pool.filter((p) => {
      if (need[p.position] === 0 || (clubs.get(p.teamId) ?? 0) >= 3) return false;
      need[p.position] -= 1;
      clubs.set(p.teamId, (clubs.get(p.teamId) ?? 0) + 1);
      return true;
    });
  }
  it("accepts a legal team and rejects a rule-breaking one on the server", async () => {
    const { POST, PUT } = await import("@/app/api/v1/fantasy/teams/route");
    const game = await db.fantasyGame.findFirstOrThrow();
    const squad = await legalSquad(game.id);
    const start = { GOALKEEPER: 1, DEFENDER: 4, MIDFIELDER: 4, FORWARD: 2 };
    let bench = 0;
    const picks = squad.map((p) => (start[p.position]-- > 0 ? { playerId: p.playerId, isStarter: true, benchOrder: null } : { playerId: p.playerId, isStarter: false, benchOrder: ++bench }));
    const [captain, vice] = picks.filter((p) => p.isStarter);
    const body = { gameId: game.id, name: "Test XI", picks, captainId: captain!.playerId, viceId: vice!.playerId };
    await signIn("manager");
    expect((await call(POST, { body: { ...body, picks: picks.map((p) => ({ ...p, isStarter: true, benchOrder: null })) } })).status).toBe(400);
    expect((await call(POST, { body: { ...body, viceId: captain!.playerId } })).status).toBe(400);
    const created = await call(POST, { body });
    expect(created.status).toBe(201);
    expect((await call(POST, { body })).status).toBe(409);
    await signIn("rival");
    expect((await call(PUT, { method: "PUT", body: { teamId: created.json.data.id, picks, captainId: captain!.playerId, viceId: vice!.playerId } })).status).toBe(403);
  });
  it("scores a match once however often it runs, even at the same time", async () => {
    await db.fantasyPoint.deleteMany();
    const written = await Promise.all([scoreFixture(fixtureId), scoreFixture(fixtureId), scoreFixture(fixtureId)]);
    expect(written.filter((n) => n > 0)).toHaveLength(1);
    const before = await db.fantasyPoint.aggregate({ _sum: { points: true } });
    await scoreFixture(fixtureId);
    expect(await db.fantasyPoint.aggregate({ _sum: { points: true } })).toEqual(before);
  });
  it("follows a corrected match, then returns to the same total when it is put back", async () => {
    const sum = async (playerId: number) => (await db.fantasyPoint.aggregate({ where: { playerId, fixtureId }, _sum: { points: true } }))._sum.points!;
    const scorer = await db.playerMatchStats.findFirstOrThrow({ where: { fixtureId, goals: { gt: 0 } } });
    const was = await sum(scorer.playerId);
    await db.playerMatchStats.update({ where: { id: scorer.id }, data: { goals: scorer.goals - 1 } });
    await scoreFixture(fixtureId);
    expect(await sum(scorer.playerId)).toBeLessThan(was);
    await db.playerMatchStats.update({ where: { id: scorer.id }, data: { goals: scorer.goals } });
    await scoreFixture(fixtureId);
    expect(await sum(scorer.playerId)).toBe(was);
  });
  it("scores a squad for a played gameweek and ranks it", async () => {
    const team = await db.fantasyTeam.findFirstOrThrow();
    const past = await db.fantasyGameweek.findFirstOrThrow({ where: { deadline: { lt: new Date() } }, orderBy: { number: "desc" } });
    const current = await db.fantasyPick.findMany({ where: { teamId: team.id } });
    await db.fantasyPick.createMany({ data: current.map((p) => ({ ...p, gameweekId: past.id })) });
    await db.fantasyTeam.update({ where: { id: team.id }, data: { createdAt: new Date(past.deadline.getTime() - 1000) } });
    for (const f of await db.fixture.findMany({ where: { matchday: past.number, status: "FINISHED", season: { isCurrent: true } } })) await scoreFixture(f.id);
    await scoreGameweek(past.id);
    const { leaderboard } = await import("@/server/fantasy/service");
    const [first] = await leaderboard(team.gameId);
    const score = await db.fantasyTeamScore.findFirstOrThrow({ where: { teamId: team.id } });
    expect(first).toMatchObject({ team: "Test XI", total: score.points, rank: 1 });
    expect(score.points).toBeGreaterThan(0);
  });
});

import { createServer, type Server } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedDemo } from "@/server/ingest/demo";
import { IngestStore } from "@/server/ingest/store";
import { livePoints } from "@/server/fantasy/scoring";
import { setupFantasyGame } from "@/server/fantasy/setup";
import { applySnapshot } from "@/server/live/apply";
import { replaySnapshot } from "@/server/live/replay";
import type { LiveSnapshot } from "@/server/live/types";
import { queueMail, sendPending } from "@/server/mail/outbox";
import { unsubscribeToken } from "@/server/mail/unsubscribe";
import { call } from "./helpers";

/** The smallest mail server that a real client will talk to. Keeps what it is given. */
const inbox: string[] = [];
let server: Server;
beforeAll(async () => {
  const tables = await db.$queryRaw<{ name: string }[]>`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(", ")} RESTART IDENTITY CASCADE`);
  await IngestStore.registerProviders();
  await seedDemo();
  await setupFantasyGame("demo-league");
  server = createServer((socket) => {
    let data: string | null = null;
    socket.write("220 test\r\n");
    socket.on("data", (chunk) => {
      const text = chunk.toString();
      if (data !== null) {
        data += text;
        if (!data.endsWith("\r\n.\r\n")) return;
        inbox.push(data);
        data = null;
        return socket.write("250 ok\r\n");
      }
      if (/^DATA/i.test(text)) {
        data = "";
        return socket.write("354 go\r\n");
      }
      if (/^QUIT/i.test(text)) return socket.end("221 bye\r\n");
      socket.write("250 ok\r\n");
    });
  }).listen(2599, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
});
afterAll(() => new Promise((r) => server.close(r)));

const address = async () => "fan@example.test";
const user = async (handle: string) => (await import("@/server/auth/viewer")).ensureUser(`dev:${handle}`, handle);
const nextMatch = async (skip = 0) => {
  const f = await db.fixture.findFirstOrThrow({ where: { status: "SCHEDULED", isReplay: false }, orderBy: { id: "asc" }, skip });
  return db.fixture.update({ where: { id: f.id }, data: { kickoffAt: new Date(Date.now() - 60_000) } });
};
const scoreOnly = (fixtureId: number, over: Partial<LiveSnapshot>): LiveSnapshot => ({ fixtureId, observedAt: new Date(), status: "LIVE", period: null, minute: 1, addedMinute: null, homeGoals: 0, awayGoals: 0, ...over });

describe("match emails", () => {
  it("sends one at kick-off and one at full time to those who asked, and none to those who did not", async () => {
    const { PATCH, POST } = await import("@/app/api/v1/watchlists/items/route");
    const match = await nextMatch();
    const body = { entityType: "FIXTURE", entityId: match.id };
    for (const handle of ["mailfan", "quietfan"]) {
      await signIn(handle);
      expect((await call(POST, { body })).status).toBe(201);
    }
    await signIn("mailfan");
    expect((await call(PATCH, { method: "PATCH", body: { ...body, emailUpdates: true, timeZone: "Asia/Kolkata" } })).status).toBe(200);
    expect((await call(PATCH, { method: "PATCH", body: { ...body, emailUpdates: true, timeZone: "Not/AZone" } })).status).toBe(400);
    await db.emailMessage.deleteMany();

    const t = Date.now();
    const at = (ms: number) => new Date(t + ms);
    for (const s of [scoreOnly(match.id, { observedAt: at(0) }), scoreOnly(match.id, { observedAt: at(1), minute: 30, homeGoals: 1 }), scoreOnly(match.id, { observedAt: at(2), status: "FINISHED", homeGoals: 2, awayGoals: 1 }), scoreOnly(match.id, { observedAt: at(3), status: "FINISHED", homeGoals: 2, awayGoals: 1 })]) await applySnapshot(s, "football-data");
    const queued = await db.emailMessage.findMany({ include: { user: true }, orderBy: { createdAt: "asc" } });
    expect(queued.map((m) => [m.user.handle, m.template])).toEqual([["mailfan", "kickoff"], ["mailfan", "fulltime"]]);

    expect(await sendPending(undefined, address)).toEqual({ sent: 2, failed: 0 });
    expect(await sendPending(undefined, address)).toEqual({ sent: 0, failed: 0 });
    expect(inbox).toHaveLength(2);
    const [first, last] = inbox as [string, string];
    expect(first).toMatch(/^From: Footlander <hello@example.test>/m);
    expect(first).toMatch(/^To: fan@example.test/m);
    expect(first).toMatch(/List-Unsubscribe-Post: List-Unsubscribe=One-Click/);
    expect(first).toMatch(/Content-Id: <footlander-logo>/i);
    expect(last).toMatch(/Subject: .*(Full-time|=\?UTF-8)/);
    // Score-only providers give no scorers, so none are invented.
    expect((queued[1]!.data as { scorers: unknown[] }).scorers).toEqual([]);
  });

  it("does not write about a match that ended long ago", async () => {
    const match = await nextMatch();
    await db.fixture.update({ where: { id: match.id }, data: { kickoffAt: new Date(Date.now() - 20 * 86_400_000) } });
    const u = await user("latefan");
    const { setEmails, watch } = await import("@/server/queries/watchlist");
    await watch(u.id, "FIXTURE", match.id);
    await setEmails(u.id, "FIXTURE", match.id, true);
    await applySnapshot(scoreOnly(match.id, { status: "FINISHED", homeGoals: 1 }), "football-data");
    expect(await db.emailMessage.count({ where: { userId: u.id, template: { not: "welcome" } } })).toBe(0);
  });

  it("retries a failure later, skips people without an address, and drops what is too late", async () => {
    await db.emailMessage.deleteMany();
    const [a, b, c] = [await user("retry"), await user("noaddress"), await user("toolate")];
    await db.emailMessage.deleteMany();
    await queueMail([a.id], "welcome", "x", { name: "A" });
    await queueMail([a.id], "welcome", "x", { name: "A" });
    await queueMail([b.id], "welcome", "x", { name: "B" });
    await queueMail([c.id], "welcome", "x", { name: "C" }, new Date(Date.now() - 1_000));
    expect(await db.emailMessage.count()).toBe(3);
    const broken = () => Promise.reject(new Error("mailbox on fire"));
    expect(await sendPending(broken, async (u) => (u.id === b.id ? null : "a@example.test"))).toEqual({ sent: 0, failed: 1 });
    const state = new Map((await db.emailMessage.findMany()).map((m) => [m.userId, m]));
    expect(state.get(a.id)).toMatchObject({ status: "PENDING", attempts: 1, error: "mailbox on fire" });
    expect(state.get(a.id)!.nextTryAt.getTime()).toBeGreaterThan(Date.now());
    expect(state.get(b.id)).toMatchObject({ status: "SKIPPED", error: "no verified address" });
    expect(state.get(c.id)).toMatchObject({ status: "SKIPPED", error: "too late to be useful" });
  });

  it("stops everything from the link in an email, without signing in", async () => {
    const u = await user("mailfan");
    const { POST } = await import("@/app/api/v1/unsubscribe/route");
    const send = (token: string) => POST(new Request(`http://localhost:3000/api/v1/unsubscribe?token=${encodeURIComponent(token)}`, { method: "POST" }));
    expect((await send("nonsense.token")).status).toBe(400);
    expect(await db.watchlistItem.count({ where: { emailUpdates: true, watchlist: { userId: u.id } } })).toBe(1);
    expect((await send(unsubscribeToken(u.id))).status).toBe(200);
    expect(await db.watchlistItem.count({ where: { emailUpdates: true, watchlist: { userId: u.id } } })).toBe(0);
  });
});

describe("a score-only provider", () => {
  it("never wipes the events or goals of a match that is already complete", async () => {
    const done = await db.fixture.findFirstOrThrow({ where: { status: "FINISHED", isReplay: false, events: { some: {} } } });
    const count = () => Promise.all([db.matchEvent.count({ where: { fixtureId: done.id, voidedAt: null } }), db.goal.count({ where: { fixtureId: done.id } })]);
    const before = await count();
    expect((await applySnapshot(scoreOnly(done.id, { status: "FINISHED", homeGoals: 9, observedAt: new Date(Date.now() + 1_000) }), "football-data")).verdict).toBe("finished");
    expect(await count()).toEqual(before);
    expect((await db.fixture.findUniqueOrThrow({ where: { id: done.id } })).homeGoals).toBe(done.homeGoals);
  });
});

describe("fantasy", () => {
  it("shows provisional points during a match and keeps them out of the ledger", async () => {
    const game = await db.fantasyGame.findFirstOrThrow();
    const source = await db.fixture.findFirstOrThrow({ where: { status: "FINISHED", isReplay: false, seasonId: game.seasonId, homeGoals: { gt: 0 }, playerStats: { some: {} } } });
    const target = await nextMatch(1);
    const snapshot = (await replaySnapshot(await (await import("@/server/live/replay")).startReplay(source.id), 80))!;
    const before = await db.fantasyPoint.count();
    await applySnapshot({ ...snapshot, fixtureId: target.id, status: "LIVE", observedAt: new Date() }, "demo");
    const live = await livePoints(game, target.matchday!);
    expect(live.size).toBeGreaterThan(0);
    expect([...live.values()].every((v) => v.fixtureId === target.id)).toBe(true);
    expect(await db.fantasyPoint.count()).toBe(before);
    const { GET } = await import("@/app/api/v1/fantasy/players/route");
    const { status, json } = await call(GET, { path: `/api/v1/fantasy/players?game=${game.id}&sort=points&pageSize=5` });
    expect(status).toBe(200);
    expect(json.data).toHaveLength(5);
    expect(json.data[0]).toHaveProperty("past");
    expect((await call(GET, { path: "/api/v1/fantasy/players?game=999" })).status).toBe(404);
  });
});

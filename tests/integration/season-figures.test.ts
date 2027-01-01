import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { seedDemo } from "@/server/ingest/demo";
import { reconcileSeasons } from "@/server/ingest/reconcile";
import { IngestStore } from "@/server/ingest/store";

describe("season figures with holes in the source", () => {
  let seasonId = 0;
  const counted = new Map<string, number>();
  beforeAll(async () => {
    const tables = await db.$queryRaw<{ name: string }[]>`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(", ")} RESTART IDENTITY CASCADE`);
    await IngestStore.registerProviders();
    await seedDemo();
    const goals = await db.goal.findMany({ where: { isOwnGoal: false, scorerId: { not: null }, fixture: { isReplay: false } }, select: { seasonId: true, scorerId: true, teamId: true } });
    seasonId = goals[0]!.seasonId;
    for (const g of goals.filter((x) => x.seasonId === seasonId)) counted.set(`${g.scorerId}:${g.teamId}`, (counted.get(`${g.scorerId}:${g.teamId}`) ?? 0) + 1);
    // What the source sends for an old season: appearances, and zeros where it knows nothing.
    await db.playerSeasonStats.updateMany({ where: { seasonId }, data: { sourceKey: "11footy", goals: 0, assists: 0, yellowCards: 0, appearances: 30, metrics: { shots: 0, foulsSuffered: 0, penaltiesTaken: 0, penaltiesScored: 0 } } });
  });

  it("counts goals from the matches and turns a season of zeros into not recorded", async () => {
    await reconcileSeasons([seasonId]);
    const rows = await db.playerSeasonStats.findMany({ where: { seasonId } });
    expect(counted.size).toBeGreaterThan(5);
    for (const r of rows) expect(r.goals).toBe(counted.get(`${r.playerId}:${r.teamId}`) ?? 0);
    for (const r of rows) expect([r.assists, r.yellowCards, (r.metrics as Record<string, number>).shots]).toEqual([null, null, undefined]);
  });
  it("changes nothing the second time, and keeps a higher figure from the source", async () => {
    const one = (await db.playerSeasonStats.findFirst({ where: { seasonId } }))!;
    await db.playerSeasonStats.update({ where: { id: one.id }, data: { goals: 50 } });
    const before = await db.playerSeasonStats.findMany({ where: { seasonId }, orderBy: { id: "asc" }, omit: { updatedAt: true } });
    await reconcileSeasons([seasonId]);
    expect(await db.playerSeasonStats.findMany({ where: { seasonId }, orderBy: { id: "asc" }, omit: { updatedAt: true } })).toEqual(before);
  });
});

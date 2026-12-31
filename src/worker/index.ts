import "dotenv/config";
import * as Sentry from "@sentry/nextjs";
import { Queue, Worker, type Job, type JobsOptions } from "bullmq";
import { env } from "@/lib/env";
import { bumpDataVersion } from "@/server/cache";
import { db } from "@/server/db";
import { scoreEverything } from "@/server/fantasy/scoring";
import { IngestStore } from "@/server/ingest/store";
import { applySnapshot } from "@/server/live/apply";
import { replaySnapshot } from "@/server/live/replay";
import { logger } from "@/server/logger";
import { announce } from "@/server/notifications/notify";
import { ApiFootballProvider, QuotaError } from "@/server/providers/api-football";
import { assertLicensed } from "@/server/providers/registry";
import { createRedis } from "@/server/redis";
import { QUEUE, type ReplayJob } from "@/server/live/queue";

const e = env();
if (e.SENTRY_DSN) Sentry.init({ dsn: e.SENTRY_DSN, environment: e.APP_ENV });

const connection = createRedis();
const RETRY: JobsOptions = { attempts: 4, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 200, removeOnFail: 500 };
const queue = new Queue(QUEUE, { connection, defaultJobOptions: RETRY });
const provider = e.API_FOOTBALL_KEY ? new ApiFootballProvider(e.API_FOOTBALL_KEY) : null;

/** Seconds between live polls that keep a day of football inside the request allowance. */
export function pollSeconds(dailyLimit: number): number {
  // Two requests a poll, over twelve hours of play, with a tenth of the allowance kept back.
  return Math.max(15, Math.ceil((12 * 3600 * 2) / (dailyLimit * 0.9)));
}

const handlers: Record<string, (job: Job) => Promise<unknown>> = {
  async live() {
    if (!provider) return "no live provider";
    // Between match days there is nothing to ask for, so no request is spent.
    const near = await db.fixture.count({ where: { isReplay: false, OR: [{ status: { in: ["LIVE", "HALF_TIME"] } }, { status: "SCHEDULED", kickoffAt: { gte: new Date(Date.now() - 3 * 3600_000), lte: new Date(Date.now() + 5 * 60_000) } }] } });
    if (!near) return "nothing in play";
    const snapshots = await provider.poll();
    for (const s of snapshots) await applySnapshot(s, provider.key);
    return snapshots.length;
  },
  async replay(job: Job<ReplayJob>) {
    const { fixtureId, clock, minutesPerTick, tickMs } = job.data;
    const snapshot = await replaySnapshot(fixtureId, clock);
    if (!snapshot) return "replay removed";
    await applySnapshot(snapshot, "footlander");
    if (snapshot.status !== "FINISHED") {
      await queue.add("replay", { ...job.data, clock: clock + minutesPerTick }, { delay: tickMs, jobId: `replay-${fixtureId}-${clock + minutesPerTick}`, removeOnComplete: true });
    }
    return snapshot.minute;
  },
  async schedule() {
    return provider ? provider.syncSchedule() : "no live provider";
  },
  async datasets() {
    const { ingestOpenfootball } = await import("@/server/ingest/openfootball");
    await ingestOpenfootball();
    try {
      assertLicensed("11footy", e);
      const { ingestElevenfooty } = await import("@/server/ingest/elevenfooty");
      await ingestElevenfooty({ detailSince: 2023, refresh: true });
    } catch (err) {
      logger.info({ reason: (err as Error).message }, "11footy refresh skipped");
    }
    await bumpDataVersion();
    return scoreEverything();
  },
  async reminders() {
    const soon = await db.fixture.findMany({
      where: { status: "SCHEDULED", kickoffExact: true, isReplay: false, kickoffAt: { gte: new Date(), lte: new Date(Date.now() + 15 * 60_000) } },
      include: { homeTeam: true, awayTeam: true },
    });
    for (const f of soon) {
      await announce(
        { type: "KICKOFF", dedupeKey: `reminder:${f.id}`, title: "Kick-off soon", body: `${f.homeTeam.name} v ${f.awayTeam.name} starts within 15 minutes.`, href: `/matches/${f.id}` },
        [{ entityType: "FIXTURE", entityId: f.id }, { entityType: "TEAM", entityId: f.homeTeamId }, { entityType: "TEAM", entityId: f.awayTeamId }, { entityType: "COMPETITION", entityId: f.competitionId }],
      );
    }
    return soon.length;
  },
  fantasy: () => scoreEverything(),
};

async function main() {
  await IngestStore.registerProviders();
  const every = (name: string, pattern: { every: number } | { pattern: string }) => queue.upsertJobScheduler(name, pattern, { name, opts: RETRY });
  if (provider) {
    await every("live", { every: pollSeconds(e.API_FOOTBALL_DAILY_LIMIT) * 1000 });
    await every("schedule", { pattern: "15 4 * * *" });
  } else {
    await queue.removeJobScheduler("live");
    await queue.removeJobScheduler("schedule");
    logger.warn("API_FOOTBALL_KEY is not set: no live scores. Replays still work (npm run replay).");
  }
  await every("reminders", { every: 60_000 });
  await every("fantasy", { every: 15 * 60_000 });
  await every("datasets", { pattern: "40 5 * * *" });

  const worker = new Worker(
    QUEUE,
    async (job) => {
      const handler = handlers[job.name];
      if (!handler) throw new Error(`No handler for job "${job.name}"`);
      return handler(job);
    },
    { connection, concurrency: 4, lockDuration: 600_000 },
  );
  worker.on("failed", (job, err) => {
    // Running out of quota is expected on the free plan and fixes itself at midnight UTC.
    if (err instanceof QuotaError) return logger.warn(err.message);
    logger.error({ err, job: job?.name, attempt: job?.attemptsMade }, "job failed");
    Sentry.captureException(err, { tags: { job: job?.name } });
  });
  worker.on("completed", (job, result) => logger.debug({ job: job.name, result }, "job done"));
  logger.info({ live: provider?.key ?? "none" }, "worker started");

  const stop = async (signal: string) => {
    logger.info({ signal }, "worker stopping");
    await worker.close();
    await queue.close();
    connection.disconnect();
    await db.$disconnect();
    process.exit(0);
  };
  process.once("SIGTERM", () => void stop("SIGTERM"));
  process.once("SIGINT", () => void stop("SIGINT"));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, "worker could not start");
  process.exit(1);
});

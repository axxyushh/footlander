import "dotenv/config";
import * as Sentry from "@sentry/nextjs";
import { Queue, Worker, type Job, type JobsOptions } from "bullmq";
import { env } from "@/lib/env";
import { bumpDataVersion } from "@/server/cache";
import { db } from "@/server/db";
import { buildHistory, scoreEverything } from "@/server/fantasy/scoring";
import { FANTASY_LEAGUES } from "@/server/fantasy/setup";
import { IngestStore } from "@/server/ingest/store";
import { applySnapshot } from "@/server/live/apply";
import { replaySnapshot } from "@/server/live/replay";
import { logger } from "@/server/logger";
import { mailConfigured, sendPending } from "@/server/mail/outbox";
import { kickoffEmail } from "@/server/notifications/match-email";
import { announce } from "@/server/notifications/notify";
import { ApiFootballProvider, QuotaError } from "@/server/providers/api-football";
import { FootballDataProvider } from "@/server/providers/football-data";
import { assertLicensed } from "@/server/providers/registry";
import { createRedis, readyRedis, redis } from "@/server/redis";
import { QUEUE, type ReplayJob } from "@/server/live/queue";

const e = env();
if (e.SENTRY_DSN) Sentry.init({ dsn: e.SENTRY_DSN, environment: e.APP_ENV });

const RETRY: JobsOptions = { attempts: 4, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 200, removeOnFail: 500 };
/** Set once Redis has answered. Without it the jobs run on timers in this process. */
let queue: Queue | null = null;
const provider = e.API_FOOTBALL_KEY ? new ApiFootballProvider(e.API_FOOTBALL_KEY) : e.FOOTBALL_DATA_KEY ? new FootballDataProvider(e.FOOTBALL_DATA_KEY) : null;
const liveEvery = () => (e.API_FOOTBALL_KEY ? pollSeconds(e.API_FOOTBALL_DAILY_LIMIT) : 60) * 1000;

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
      await queue?.add("replay", { ...job.data, clock: clock + minutesPerTick }, { delay: tickMs, jobId: `replay-${fixtureId}-${clock + minutesPerTick}`, removeOnComplete: true });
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
    await buildHistory(FANTASY_LEAGUES);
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
    if (!provider) await kickoffByClock();
    return soon.length;
  },
  fantasy: () => scoreEverything(),
  mail: () => sendPending(),
  async photos() {
    const last = await db.syncRun.findFirst({ where: { providerKey: "wikimedia", status: "SUCCEEDED", startedAt: { gte: new Date(Date.now() - 6 * 86_400_000) } } });
    if (last) return "recent";
    const { ingestPhotos } = await import("@/server/ingest/wikimedia");
    const result = await ingestPhotos();
    await bumpDataVersion();
    return result;
  },
};

/** With no score provider nobody can confirm a start, so watchers are told it is kick-off time, in those words. */
async function kickoffByClock(): Promise<void> {
  const due = await db.fixture.findMany({
    where: { status: "SCHEDULED", kickoffExact: true, isReplay: false, isDemo: false, kickoffAt: { gt: new Date(Date.now() - 10 * 60_000), lte: new Date() } },
    include: { homeTeam: true, awayTeam: true, competition: true },
  });
  for (const f of due) {
    await announce(
      { type: "KICKOFF", dedupeKey: `kickoff:${f.id}`, title: "Kick-off time", body: `${f.homeTeam.name} v ${f.awayTeam.name} was due to start now.`, href: `/matches/${f.id}`, email: kickoffEmail(f, false) },
      [{ entityType: "FIXTURE", entityId: f.id }, { entityType: "TEAM", entityId: f.homeTeamId }, { entityType: "TEAM", entityId: f.awayTeamId }, { entityType: "COMPETITION", entityId: f.competitionId }],
    );
  }
}

/** True when something answers at REDIS_URL. */
async function redisAnswers(): Promise<boolean> {
  if (!e.REDIS_URL) return false;
  return (await readyRedis(2_500)) !== null;
}

interface Schedule { name: string; everyMs?: number; dailyAt?: string }
const schedules = (): Schedule[] => [
  ...(provider ? [{ name: "live", everyMs: liveEvery() }, { name: "schedule", dailyAt: "04:15" }] : []),
  { name: "reminders", everyMs: 60_000 },
  { name: "mail", everyMs: 15_000 },
  { name: "fantasy", everyMs: 15 * 60_000 },
  { name: "datasets", dailyAt: "05:40" },
  { name: "photos", dailyAt: "06:30" },
];

/** Runs every job on timers, one at a time per job. Enough for one machine, and needs no Redis. */
function runOnTimers(): () => void {
  const busy = new Set<string>();
  const run = async (name: string) => {
    if (busy.has(name)) return;
    busy.add(name);
    try {
      logger.debug({ job: name, result: await handlers[name]!({} as Job) }, "job done");
    } catch (err) {
      if (err instanceof QuotaError) logger.warn(err.message);
      else {
        logger.error({ err, job: name }, "job failed");
        Sentry.captureException(err, { tags: { job: name } });
      }
    } finally {
      busy.delete(name);
    }
  };
  const timers = schedules().flatMap((s) => {
    if (s.everyMs) return [setInterval(() => void run(s.name), s.everyMs)];
    let done = "";
    return [setInterval(() => {
      const now = new Date().toISOString();
      if (now.slice(11, 16) === s.dailyAt && done !== now.slice(0, 10)) {
        done = now.slice(0, 10);
        void run(s.name);
      }
    }, 20_000)];
  });
  // A laptop is rarely awake at four in the morning, so the daily jobs also run at start-up.
  void (async () => {
    if (provider) await run("schedule");
    await run("reminders");
    await run("photos");
  })();
  return () => timers.forEach(clearInterval);
}

async function main() {
  await IngestStore.registerProviders();
  if (!provider) logger.warn("No score provider: set FOOTBALL_DATA_KEY (free) or API_FOOTBALL_KEY. Kick-off emails go by the clock, and there are no full-time emails.");
  if (!mailConfigured()) logger.warn("Emails are off: set SMTP_URL and EMAIL_FROM.");
  let stopWork: () => Promise<void>;
  if (await redisAnswers()) {
    const connection = createRedis();
    const q = (queue = new Queue(QUEUE, { connection, defaultJobOptions: RETRY }));
    const wanted = schedules();
    for (const s of wanted) await q.upsertJobScheduler(s.name, s.everyMs ? { every: s.everyMs } : { pattern: `${Number(s.dailyAt!.slice(3))} ${Number(s.dailyAt!.slice(0, 2))} * * *` }, { name: s.name, opts: RETRY });
    for (const name of ["live", "schedule"]) if (!wanted.some((s) => s.name === name)) await q.removeJobScheduler(name);
    if (provider) await q.add("schedule", {}, { jobId: `schedule-${Date.now()}` });
    await q.add("photos", {}, { jobId: `photos-${Date.now()}` });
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
    stopWork = async () => {
      await worker.close();
      await q.close();
      connection.disconnect();
    };
  } else {
    logger.warn("Redis is not running, so jobs run on timers here. Pages refresh scores by themselves every 20 seconds. Replays need Redis.");
    const stopTimers = runOnTimers();
    stopWork = async () => stopTimers();
  }
  logger.info({ scores: provider?.key ?? "none", emails: mailConfigured() }, "worker started");

  const stop = async (signal: string) => {
    logger.info({ signal }, "worker stopping");
    await stopWork();
    redis()?.disconnect();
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

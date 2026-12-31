import { Queue } from "bullmq";
import { createRedis } from "../redis";
import { startReplay } from "./replay";

export const QUEUE = "footlander";

export interface ReplayJob {
  fixtureId: number;
  clock: number;
  minutesPerTick: number;
  tickMs: number;
}

/** Queues a finished match to run again through the live pipeline. */
export async function queueReplay(sourceId: number, options: { minutesPerTick?: number; tickMs?: number } = {}): Promise<number> {
  const fixtureId = await startReplay(sourceId);
  const connection = createRedis();
  const queue = new Queue(QUEUE, { connection });
  const data: ReplayJob = { fixtureId, clock: 1, minutesPerTick: options.minutesPerTick ?? 1, tickMs: options.tickMs ?? 4_000 };
  await queue.add("replay", data, { attempts: 4, backoff: { type: "exponential", delay: 1_000 } });
  await queue.close();
  connection.disconnect();
  return fixtureId;
}

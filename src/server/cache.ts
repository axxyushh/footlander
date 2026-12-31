import { redis } from "./redis";
import { logger } from "./logger";

const VERSION_KEY = "fl:data-version";
const inflight = new Map<string, Promise<unknown>>();
let version = { value: "0", readAt: 0 };

async function dataVersion(): Promise<string> {
  const client = redis();
  if (!client || client.status !== "ready") return version.value;
  if (Date.now() - version.readAt < 2_000) return version.value;
  version = { value: (await client.get(VERSION_KEY)) ?? "0", readAt: Date.now() };
  return version.value;
}

/** Called after an ingest. Every cached read misses from then on; old keys expire on their own. */
export async function bumpDataVersion(): Promise<void> {
  const client = redis();
  if (!client) return;
  // A script may call this moments after the connection was opened.
  for (let i = 0; client.status !== "ready" && i < 30; i++) await new Promise((r) => setTimeout(r, 100));
  await client.incr(VERSION_KEY).catch((err: unknown) => logger.warn({ err }, "cache not cleared, old pages expire on their own"));
}

/**
 * Read-through JSON cache. Redis trouble means a slower page, never an error.
 * Values must be JSON-safe, so loaders return ISO strings rather than Dates.
 */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const client = redis();
  if (!client || client.status !== "ready") return load();
  let full: string;
  try {
    full = `fl:${await dataVersion()}:${key}`;
    const hit = await client.get(full);
    if (hit) return JSON.parse(hit) as T;
  } catch (err) {
    logger.debug({ err }, "cache read failed");
    return load();
  }
  const running = inflight.get(full);
  if (running) return running as Promise<T>;
  const work = load()
    .then(async (value) => {
      await client.set(full, JSON.stringify(value), "EX", ttlSeconds).catch(() => undefined);
      return value;
    })
    .finally(() => inflight.delete(full));
  inflight.set(full, work);
  return work;
}

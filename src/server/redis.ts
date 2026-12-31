import { Redis } from "ioredis";
import { env } from "@/lib/env";
import { logger } from "./logger";

const store = globalThis as unknown as { __footlanderRedis?: Redis | null };

/** Shared command connection. Null when REDIS_URL is unset: every caller must cope without it. */
export function redis(): Redis | null {
  if (store.__footlanderRedis !== undefined) return store.__footlanderRedis;
  const url = env().REDIS_URL;
  if (!url) return (store.__footlanderRedis = null);
  const client = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: true });
  let warned = false;
  client.on("error", (err: Error) => {
    if (!warned) logger.warn({ err: err.message }, "redis unavailable, continuing without it");
    warned = true;
  });
  client.on("ready", () => (warned = false));
  void client.connect().catch(() => undefined);
  return (store.__footlanderRedis = client);
}

/** Dedicated connection for BullMQ or subscriptions, which block or change connection mode. */
export function createRedis(): Redis {
  const url = env().REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required for background workers and live updates.");
  const client = new Redis(url, { maxRetriesPerRequest: null });
  client.on("error", (err: Error) => logger.warn({ err: err.message }, "redis connection error"));
  return client;
}

/** The shared connection once it can take commands, or null after a short wait. For scripts and workers. */
export async function readyRedis(waitMs = 3_000): Promise<Redis | null> {
  const client = redis();
  for (let waited = 0; client && client.status !== "ready" && waited < waitMs; waited += 50) await new Promise((r) => setTimeout(r, 50));
  return client?.status === "ready" ? client : null;
}

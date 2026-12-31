import { redis } from "./redis";

export interface RateLimit {
  /** Requests allowed per window. */
  max: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
}

const memory = new Map<string, { count: number; expires: number }>();

function hitMemory(key: string, limit: RateLimit): RateLimitResult {
  const now = Date.now();
  if (memory.size > 10_000) for (const [k, v] of memory) if (v.expires < now) memory.delete(k);
  let slot = memory.get(key);
  if (!slot || slot.expires < now) memory.set(key, (slot = { count: 0, expires: now + limit.windowSeconds * 1000 }));
  slot.count += 1;
  return {
    allowed: slot.count <= limit.max,
    remaining: Math.max(0, limit.max - slot.count),
    resetSeconds: Math.ceil((slot.expires - now) / 1000),
  };
}

const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('TTL', KEYS[1])}`;

/** Fixed-window limiter shared through Redis, falling back to per-process memory. */
export async function hit(key: string, limit: RateLimit): Promise<RateLimitResult> {
  const client = redis();
  if (!client || client.status !== "ready") return hitMemory(key, limit);
  try {
    const [count, ttl] = (await client.eval(SCRIPT, 1, `fl:rl:${key}`, limit.windowSeconds)) as [number, number];
    return { allowed: count <= limit.max, remaining: Math.max(0, limit.max - count), resetSeconds: Math.max(1, ttl) };
  } catch {
    return hitMemory(key, limit);
  }
}

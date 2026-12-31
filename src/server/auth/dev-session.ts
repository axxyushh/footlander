import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export const DEV_COOKIE = "fl_dev_session";
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

function secret(): string {
  return env().AUTH_DEV_SECRET ?? createHash("sha256").update(`dev:${env().DATABASE_URL}`).digest("hex");
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

/** Signed local-development session, so personal features can be used before Clerk is configured. */
export function createDevSession(handle: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ handle, exp: now + MAX_AGE_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readDevSession(token: string | undefined, now = Date.now()): string | null {
  const [payload, signature] = token?.split(".") ?? [];
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { handle, exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { handle?: string; exp?: number };
    return handle && exp && exp > now ? handle : null;
  } catch {
    return null;
  }
}

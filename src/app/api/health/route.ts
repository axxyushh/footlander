import { db } from "@/server/db";
import { redis } from "@/server/redis";

export const dynamic = "force-dynamic";

/** 200 when the site can serve pages. Redis being down is reported but is not fatal. */
export async function GET() {
  const started = Date.now();
  const database = await db.$queryRaw`SELECT 1`.then(() => "ok", () => "down");
  const client = redis();
  const cache = client ? await client.ping().then(() => "ok", () => "down") : "not configured";
  return Response.json({ status: database === "ok" ? (cache === "down" ? "degraded" : "ok") : "down", database, redis: cache, ms: Date.now() - started }, { status: database === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } });
}

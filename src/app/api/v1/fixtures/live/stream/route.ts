import { clientIp } from "@/server/api/route";
import { liveStream } from "@/server/live/sse";
import { listLive } from "@/server/queries/fixtures";
import { hit } from "@/server/rate-limit";

export async function GET(request: Request) {
  if (!(await hit(`sse:${clientIp(request)}`, { max: 60, windowSeconds: 60 })).allowed) return Response.json({ error: { code: "rate_limited", message: "Too many connections." } }, { status: 429 });
  return liveStream(request, "all", async () => (await listLive()).map((fixture) => ({ kind: "score", fixture })));
}

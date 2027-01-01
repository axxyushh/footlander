import { authMode } from "@/lib/env";
import { clientIp } from "@/server/api/route";
import { hasSession } from "@/server/auth/session";
import { liveStream } from "@/server/live/sse";
import { getFixture, toLiveState } from "@/server/queries/fixtures";
import { hit } from "@/server/rate-limit";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (authMode() !== "off" && !(await hasSession())) return Response.json({ error: { code: "unauthorized", message: "Sign in to follow this match." } }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return Response.json({ error: { code: "bad_request", message: "Check the match address." } }, { status: 400 });
  if (!(await hit(`sse:${clientIp(request)}`, { max: 60, windowSeconds: 60 })).allowed) return Response.json({ error: { code: "rate_limited", message: "Too many connections." } }, { status: 429 });
  return liveStream(request, id, async () => {
    const f = await getFixture(id);
    return f ? [{ kind: "match", state: toLiveState(f) }] : [];
  });
}

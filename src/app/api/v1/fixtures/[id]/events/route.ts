import { notFound } from "@/server/api/errors";
import { idParam, route } from "@/server/api/route";
import { getFixture, toLiveState } from "@/server/queries/fixtures";

export const GET = route({ params: idParam }, async ({ params }) => {
  const f = await getFixture(params.id);
  if (!f) throw notFound("Match");
  return { data: toLiveState(f).events, meta: { source: f.eventsSource, lastSyncedAt: f.lastSyncedAt } };
});

import { z } from "zod";
import { route } from "@/server/api/route";
import { unwatch, watch } from "@/server/queries/watchlist";

const body = z.object({ entityType: z.enum(["PLAYER", "TEAM", "COMPETITION", "FIXTURE"]), entityId: z.number().int().positive() });

export const POST = route({ auth: "user", body }, async ({ viewer, body }) => {
  await watch(viewer.id, body.entityType, body.entityId);
  return { data: { watching: true }, status: 201 };
});
export const DELETE = route({ auth: "user", body }, async ({ viewer, body }) => {
  await unwatch(viewer.id, body.entityType, body.entityId);
  return { data: { watching: false } };
});

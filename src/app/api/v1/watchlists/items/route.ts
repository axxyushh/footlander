import { z } from "zod";
import { route } from "@/server/api/route";
import { setEmails, unwatch, watch } from "@/server/queries/watchlist";

const body = z.object({ entityType: z.enum(["PLAYER", "TEAM", "COMPETITION", "FIXTURE"]), entityId: z.number().int().positive() });

export const POST = route({ auth: "user", body }, async ({ viewer, body }) => {
  await watch(viewer.id, body.entityType, body.entityId);
  return { data: { watching: true }, status: 201 };
});
export const PATCH = route({ auth: "user", body: body.extend({ emailUpdates: z.boolean(), timeZone: z.string().max(60).refine((z) => { try { return Boolean(new Intl.DateTimeFormat("en", { timeZone: z })); } catch { return false; } }, "Unknown time zone.").optional() }) }, async ({ viewer, body }) => {
  await setEmails(viewer.id, body.entityType, body.entityId, body.emailUpdates, body.timeZone);
  return { data: { watching: true, emailUpdates: body.emailUpdates } };
});
export const DELETE = route({ auth: "user", body }, async ({ viewer, body }) => {
  await unwatch(viewer.id, body.entityType, body.entityId);
  return { data: { watching: false } };
});

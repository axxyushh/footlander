import { z } from "zod";
import { NotificationType } from "@/generated/prisma/enums";
import { route } from "@/server/api/route";
import { db } from "@/server/db";

const body = z.object({ type: z.enum(NotificationType), inApp: z.boolean().optional(), email: z.boolean().optional() });

export const GET = route({ auth: "user" }, async ({ viewer }) => ({ data: await db.notificationPreference.findMany({ where: { userId: viewer.id } }) }));
export const PUT = route({ auth: "user", body }, async ({ viewer, body: { type, inApp, email } }) => ({
  data: await db.notificationPreference.upsert({ where: { userId_type: { userId: viewer.id, type } }, create: { userId: viewer.id, type, inApp, email }, update: { inApp, email } }),
}));

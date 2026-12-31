import { db, type Prisma } from "./db";

export async function audit(actorId: string | null, action: string, target: string, detail?: Prisma.InputJsonValue) {
  await db.auditLog.create({ data: { actorId, action, target, detail } });
}

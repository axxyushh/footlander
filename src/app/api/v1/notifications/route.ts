import { z } from "zod";
import { pageMeta, pageQuery, route } from "@/server/api/route";
import { db } from "@/server/db";

export const GET = route({ auth: "user", query: pageQuery }, async ({ viewer, query }) => {
  const where = { userId: viewer.id };
  const [rows, total, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: query.pageSize, skip: (query.page - 1) * query.pageSize }),
    db.notification.count({ where }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return { data: rows, meta: { ...pageMeta(query.page, query.pageSize, total), unread } };
});

/** Marks some or all notifications as read. */
export const PATCH = route({ auth: "user", body: z.object({ ids: z.array(z.string().max(40)).max(200).optional() }) }, async ({ viewer, body }) => {
  const { count } = await db.notification.updateMany({ where: { userId: viewer.id, readAt: null, ...(body.ids ? { id: { in: body.ids } } : {}) }, data: { readAt: new Date() } });
  return { data: { marked: count } };
});

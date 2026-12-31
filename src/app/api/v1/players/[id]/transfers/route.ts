import { db } from "@/server/db";
import { idParam, route } from "@/server/api/route";
import { transferInclude } from "@/server/queries/transfers";

export const GET = route({ params: idParam, cdnSeconds: 300 }, async ({ params }) => ({
  data: await db.transfer.findMany({ where: { playerId: params.id }, include: transferInclude, orderBy: { date: "desc" } }),
}));

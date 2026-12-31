import { z } from "zod";
import { pageMeta, pageQuery, route } from "@/server/api/route";
import { db, type Prisma } from "@/server/db";
import { dayRange, listFixtures } from "@/server/queries/fixtures";

const query = pageQuery.extend({
  date: z.iso.date().optional(),
  competition: z.string().max(80).optional(),
  season: z.coerce.number().int().optional(),
  team: z.string().max(120).optional(),
  status: z.enum(["SCHEDULED", "LIVE", "HALF_TIME", "FINISHED", "POSTPONED", "CANCELLED"]).optional(),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export const GET = route({ query, cdnSeconds: 15 }, async ({ query: q }) => {
  const where: Prisma.FixtureWhereInput = {
    isReplay: false,
    ...(q.date ? { kickoffAt: dayRange(q.date) } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.competition ? { competition: { slug: q.competition } } : {}),
    ...(q.season ? { season: { startYear: q.season } } : {}),
    ...(q.team ? { OR: [{ homeTeam: { slug: q.team } }, { awayTeam: { slug: q.team } }] } : {}),
  };
  const [data, total] = await Promise.all([listFixtures(where, { take: q.pageSize, skip: (q.page - 1) * q.pageSize, order: q.order }), db.fixture.count({ where })]);
  return { data, meta: pageMeta(q.page, q.pageSize, total) };
});

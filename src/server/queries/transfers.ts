import { z } from "zod";
import { cached } from "../cache";
import { db, Prisma } from "../db";
import { nameMatches } from "./players";

export const transferFilters = z.object({
  q: z.string().trim().max(80).optional(),
  status: z.enum(["CONFIRMED", "RUMOUR", "OBSERVED"]).optional().catch(undefined),
  team: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1_000).default(1).catch(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(30).catch(30),
});
export type TransferFilters = z.infer<typeof transferFilters>;

const TEAM = { select: { id: true, slug: true, name: true, shortName: true, colour: true, altColour: true, badgeUrl: true, kind: true, countryCode: true } } as const;
export const transferInclude = { player: { select: { id: true, slug: true, fullName: true, nationalityCode: true, positionGroup: true } }, fromTeam: TEAM, toTeam: TEAM } satisfies Prisma.TransferInclude;
export type TransferRow = Prisma.TransferGetPayload<{ include: typeof transferInclude }>;

export async function searchTransfers(f: TransferFilters): Promise<{ transfers: TransferRow[]; total: number }> {
  const where: Prisma.TransferWhereInput = {
    ...(f.status ? { status: f.status } : {}),
    ...(f.team ? { OR: [{ fromTeam: { slug: f.team } }, { toTeam: { slug: f.team } }] } : {}),
  };
  if (f.q) {
    const ids = await db.$queryRaw<{ id: number }[]>`SELECT p.id FROM "Player" p WHERE ${nameMatches(Prisma.sql`p."searchName"`, f.q)} LIMIT 500`;
    where.playerId = { in: ids.map((r) => r.id) };
  }
  const [transfers, total] = await Promise.all([
    db.transfer.findMany({ where, include: transferInclude, orderBy: [{ date: "desc" }, { id: "desc" }], take: f.pageSize, skip: (f.page - 1) * f.pageSize }),
    db.transfer.count({ where }),
  ]);
  return { transfers, total };
}

export const transferCounts = () =>
  cached("transfer-counts", 300, async () => {
    const rows = await db.transfer.groupBy({ by: ["status", "isDemo"], _count: true });
    return rows.map((r) => ({ status: r.status, isDemo: r.isDemo, count: r._count }));
  });

export interface ClubBalance {
  slug: string;
  name: string;
  spent: number;
  income: number;
  currency: string;
  isDemo: boolean;
}

/** Only confirmed deals with a published fee count. Currencies are never mixed. */
export const clubBalances = () =>
  cached("club-balances", 600, () =>
    db.$queryRaw<ClubBalance[]>`
      SELECT t.slug, t.name, sum(x.spent) AS spent, sum(x.income) AS income, x.currency, bool_or(x.demo) AS "isDemo" FROM (
        SELECT "toTeamId" AS id, "feeAmount" AS spent, 0::float AS income, "feeCurrency" AS currency, "isDemo" AS demo FROM "Transfer" WHERE status = 'CONFIRMED' AND "feeAmount" > 0 AND "toTeamId" IS NOT NULL
        UNION ALL SELECT "fromTeamId", 0, "feeAmount", "feeCurrency", "isDemo" FROM "Transfer" WHERE status = 'CONFIRMED' AND "feeAmount" > 0 AND "fromTeamId" IS NOT NULL
      ) x JOIN "Team" t ON t.id = x.id GROUP BY t.id, x.currency ORDER BY spent DESC LIMIT 20`,
  );

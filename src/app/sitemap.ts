import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env().NEXT_PUBLIC_SITE_URL;
  const [competitions, teams, players] = await Promise.all([
    db.competition.findMany({ where: { isDemo: false }, select: { slug: true } }),
    db.team.findMany({ where: { isDemo: false }, select: { slug: true }, take: 5_000 }),
    db.player.findMany({ where: { isDemo: false, currentTeamId: { not: null } }, select: { slug: true, updatedAt: true }, orderBy: { id: "asc" }, take: 40_000 }),
  ]);
  return [
    ...["", "/live", "/competitions", "/teams", "/players", "/compare", "/analytics", "/goals", "/transfers", "/community", "/fantasy", "/data-sources"].map((p) => ({ url: `${base}${p}` })),
    ...competitions.map((c) => ({ url: `${base}/competitions/${c.slug}` })),
    ...teams.map((t) => ({ url: `${base}/teams/${t.slug}` })),
    ...players.map((p) => ({ url: `${base}/players/${p.slug}`, lastModified: p.updatedAt })),
  ];
}

import { db } from "../db";
import { foundedIn } from "./teams";
import { listFixtures, type FixtureDto } from "./fixtures";

export interface MyClub {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  kind: "CLUB" | "NATIONAL";
  countryCode: string | null;
  colour: string | null;
  altColour: string | null;
  badgeUrl: string | null;
  favourite: boolean;
  league: { name: string; position: number | null; points: number | null; played: number } | null;
  form: string;
  next: FixtureDto | null;
  nickname: string | null;
  ground: string | null;
  founded: string | null;
  titles: number;
}

const SHOWN = 24;

/** The clubs and national teams someone follows, each with how it is doing. The favourite comes first. */
export async function myClubs(user: { id: string; favouriteClubId: number | null }): Promise<MyClub[]> {
  const follows = await db.follow.findMany({ where: { userId: user.id, targetType: "TEAM" }, orderBy: { createdAt: "asc" }, take: 200 });
  const ids = follows.map((f) => Number(f.targetId)).filter(Number.isInteger);
  const wanted = [...new Set([...(user.favouriteClubId ? [user.favouriteClubId] : []), ...ids])].slice(0, SHOWN);
  if (!wanted.length) return [];
  const teams = await db.team.findMany({
    where: { id: { in: wanted } },
    include: {
      profile: { select: { nickname: true, ground: true, founded: true } },
      seasons: { where: { season: { isCurrent: true, competition: { kind: "LEAGUE" } } }, include: { season: { include: { competition: { select: { name: true } } } } }, take: 1 },
      _count: { select: { achievements: { where: { kind: "TROPHY" } } } },
    },
  });
  const clubs = await Promise.all(
    teams.map(async (t): Promise<MyClub> => {
      const mine = { OR: [{ homeTeamId: t.id }, { awayTeamId: t.id }], isReplay: false };
      const [recent, next] = await Promise.all([listFixtures({ ...mine, status: "FINISHED" }, { take: 5, order: "desc" }), listFixtures({ ...mine, status: "SCHEDULED", kickoffAt: { gte: new Date() } }, { take: 1 })]);
      const row = t.seasons[0];
      return {
        id: t.id, slug: t.slug, name: t.name, shortName: t.shortName, kind: t.kind, countryCode: t.countryCode, colour: t.colour, altColour: t.altColour, badgeUrl: t.badgeUrl,
        favourite: t.id === user.favouriteClubId,
        league: row ? { name: row.season.competition.name, position: row.position, points: row.points, played: row.played } : null,
        form: [...recent].reverse().map((f) => {
          const diff = ((f.homeGoals ?? 0) - (f.awayGoals ?? 0)) * (f.home.id === t.id ? 1 : -1);
          return diff > 0 ? "W" : diff < 0 ? "L" : "D";
        }).join(""),
        next: next[0] ?? null, nickname: t.profile?.nickname ?? null, ground: t.profile?.ground ?? t.stadium, founded: foundedIn(t), titles: t._count.achievements,
      };
    }),
  );
  return clubs.sort((a, b) => wanted.indexOf(a.id) - wanted.indexOf(b.id));
}

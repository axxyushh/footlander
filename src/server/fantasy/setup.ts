import type { PositionGroup } from "@/generated/prisma/client";
import { db } from "../db";
import { chunk } from "../ingest/store";
import { priceFor } from "./rules";

const HOUR = 3_600_000;
export const FANTASY_LEAGUES = ["premier-league", "la-liga", "serie-a", "bundesliga", "ligue-1"];

/** Creates or refreshes the fantasy game for a competition's current season. Prices are set once. */
export async function setupFantasyGame(competitionSlug: string): Promise<{ game: string; gameweeks: number; players: number } | null> {
  const season = await db.season.findFirst({ where: { competition: { slug: competitionSlug }, isCurrent: true }, include: { competition: true } });
  if (!season) return null;
  const slug = `${competitionSlug}-${season.label.replace("/", "-")}`;
  const game = await db.fantasyGame.upsert({
    where: { slug },
    create: { slug, name: `${season.competition.name} ${season.label}`, seasonId: season.id, isDemo: season.competition.isDemo },
    update: {},
  });
  const fixtures = await db.fixture.findMany({ where: { seasonId: season.id, matchday: { not: null }, isReplay: false }, select: { matchday: true, kickoffAt: true, homeTeamId: true, awayTeamId: true } });
  const weeks = new Map<number, number[]>();
  for (const f of fixtures) weeks.set(f.matchday!, [...(weeks.get(f.matchday!) ?? []), f.kickoffAt.getTime()]);
  for (const [number, times] of weeks) {
    times.sort((a, b) => a - b);
    // A rearranged match must not drag the deadline: use the start of the main cluster.
    const middle = times[Math.floor(times.length / 2)]!;
    const main = times.filter((t) => Math.abs(t - middle) < 5 * 24 * HOUR);
    const data = { deadline: new Date(main[0]! - 1.5 * HOUR), endsAt: new Date(main.at(-1)! + 3 * HOUR) };
    await db.fantasyGameweek.upsert({ where: { gameId_number: { gameId: game.id, number } }, create: { gameId: game.id, number, ...data }, update: data });
  }
  const teamIds = [...new Set(fixtures.flatMap((f) => [f.homeTeamId, f.awayTeamId]))];
  const known = new Set((await db.fantasyPlayer.findMany({ where: { gameId: game.id }, select: { playerId: true } })).map((p) => p.playerId));
  const players = await db.player.findMany({
    where: { currentTeamId: { in: teamIds }, positionGroup: { not: null } },
    select: { id: true, positionGroup: true, currentTeamId: true, seasonStats: { where: { startYear: { gte: season.startYear - 1 }, season: { competition: { kind: "LEAGUE" } } } } },
  });
  const rows = players
    .filter((p) => !known.has(p.id))
    .map((p) => {
      const totals = p.seasonStats.reduce(
        (t, s) => ({
          appearances: t.appearances + s.appearances,
          minutes: t.minutes + (s.minutes ?? 0),
          goals: t.goals + s.goals,
          assists: t.assists + (s.assists ?? 0),
          cleanSheets: t.cleanSheets + Number((s.metrics as Record<string, number>).cleanSheets ?? 0),
        }),
        { appearances: 0, minutes: 0, goals: 0, assists: 0, cleanSheets: 0 },
      );
      const position = p.positionGroup as PositionGroup;
      return { gameId: game.id, playerId: p.id, position, teamId: p.currentTeamId!, price: priceFor(position, totals) };
    });
  for (const part of chunk(rows)) await db.fantasyPlayer.createMany({ data: part, skipDuplicates: true });
  return { game: game.name, gameweeks: weeks.size, players: known.size + rows.length };
}

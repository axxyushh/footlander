import { cache } from "react";
import type { FixtureStatus, Prisma } from "@/generated/prisma/client";
import { db } from "../db";

const TEAM = { select: { id: true, slug: true, name: true, shortName: true, colour: true, altColour: true, badgeUrl: true, kind: true, countryCode: true, gender: true } } as const;

export const fixtureListInclude = {
  homeTeam: TEAM,
  awayTeam: TEAM,
  competition: { select: { id: true, slug: true, name: true, countryCode: true, gender: true, tier: true } },
  season: { select: { label: true, startYear: true } },
  replayOf: { select: { kickoffAt: true } },
} satisfies Prisma.FixtureInclude;

export type FixtureListRow = Prisma.FixtureGetPayload<{ include: typeof fixtureListInclude }>;

export interface FixtureDto {
  id: number;
  kickoffAt: string;
  kickoffExact: boolean;
  status: FixtureStatus;
  minute: number | null;
  addedMinute: number | null;
  period: string | null;
  home: FixtureListRow["homeTeam"];
  away: FixtureListRow["awayTeam"];
  homeGoals: number | null;
  awayGoals: number | null;
  homePens: number | null;
  awayPens: number | null;
  competition: FixtureListRow["competition"];
  season: string;
  stage: string | null;
  groupName: string | null;
  matchday: number | null;
  isDemo: boolean;
  isReplay: boolean;
  replayOf: string | null;
  lastSyncedAt: string;
  sourceKey: string;
}

export function toFixtureDto(f: FixtureListRow): FixtureDto {
  return {
    id: f.id,
    kickoffAt: f.kickoffAt.toISOString(),
    kickoffExact: f.kickoffExact,
    status: f.status,
    minute: f.minute,
    addedMinute: f.addedMinute,
    period: f.period,
    home: f.homeTeam,
    away: f.awayTeam,
    homeGoals: f.homeGoals,
    awayGoals: f.awayGoals,
    homePens: f.homePens,
    awayPens: f.awayPens,
    competition: f.competition,
    season: f.season.label,
    stage: f.stage,
    groupName: f.groupName,
    matchday: f.matchday,
    isDemo: f.isDemo,
    isReplay: f.isReplay,
    replayOf: f.replayOf?.kickoffAt.toISOString() ?? null,
    lastSyncedAt: f.lastSyncedAt.toISOString(),
    sourceKey: f.sourceKey,
  };
}

export async function listFixtures(where: Prisma.FixtureWhereInput, options: { take?: number; skip?: number; order?: "asc" | "desc" } = {}): Promise<FixtureDto[]> {
  const order = options.order ?? "asc";
  const rows = await db.fixture.findMany({ where, include: fixtureListInclude, orderBy: [{ kickoffAt: order }, { id: order }], take: options.take ?? 50, skip: options.skip });
  return rows.map(toFixtureDto);
}

export const listLive = () => listFixtures({ status: { in: ["LIVE", "HALF_TIME"] } });

/** Fixtures of one calendar day in the viewer's zone, given as a UTC range. */
export function dayRange(date: string, offsetMinutes = 0): { gte: Date; lt: Date } {
  const start = Date.parse(`${date}T00:00:00Z`) - offsetMinutes * 60_000;
  return { gte: new Date(start), lt: new Date(start + 86_400_000) };
}

export const getFixture = cache(async (id: number) => {
  return db.fixture.findUnique({
    where: { id },
    include: {
      ...fixtureListInclude,
      events: {
        where: { voidedAt: null },
        orderBy: [{ sequence: "asc" }, { id: "asc" }],
        include: { player: { select: { slug: true, shortName: true, fullName: true, photoUrl: true } }, relatedPlayer: { select: { slug: true, shortName: true, fullName: true } } },
      },
      teamStats: true,
      playerStats: { include: { player: { select: { id: true, slug: true, shortName: true, fullName: true, photoUrl: true, primaryPosition: true } } }, orderBy: [{ started: "desc" }, { gridSlot: "asc" }, { shirtNumber: "asc" }] },
    },
  });
});
export type FixtureDetail = NonNullable<Awaited<ReturnType<typeof getFixture>>>;

/** The part of a match that changes while it is played. This is what the live stream carries. */
export function toLiveState(f: FixtureDetail) {
  return {
    fixture: toFixtureDto(f),
    events: f.events.map((e) => ({
      id: e.id,
      type: e.type,
      minute: e.minute,
      addedMinute: e.addedMinute,
      side: e.teamId === f.homeTeamId ? ("home" as const) : e.teamId === f.awayTeamId ? ("away" as const) : null,
      player: e.player ? { slug: e.player.slug, name: e.player.shortName, photoUrl: e.player.photoUrl } : null,
      related: e.relatedPlayer ? { slug: e.relatedPlayer.slug, name: e.relatedPlayer.shortName } : null,
      detail: e.detail,
      homeScore: e.homeScore,
      awayScore: e.awayScore,
    })),
    stats: {
      home: (f.teamStats.find((s) => s.teamId === f.homeTeamId)?.metrics ?? null) as Record<string, number> | null,
      away: (f.teamStats.find((s) => s.teamId === f.awayTeamId)?.metrics ?? null) as Record<string, number> | null,
    },
  };
}
export type LiveState = ReturnType<typeof toLiveState>;

export async function headToHead(a: number, b: number, beforeId?: number): Promise<{ matches: FixtureDto[]; total: number; aWins: number; draws: number; bWins: number }> {
  const where: Prisma.FixtureWhereInput = {
    status: "FINISHED",
    isReplay: false,
    ...(beforeId ? { id: { not: beforeId } } : {}),
    OR: [{ homeTeamId: a, awayTeamId: b }, { homeTeamId: b, awayTeamId: a }],
  };
  const all = await db.fixture.findMany({ where, select: { homeTeamId: true, homeGoals: true, awayGoals: true } });
  let aWins = 0;
  let bWins = 0;
  for (const m of all) {
    const diff = ((m.homeGoals ?? 0) - (m.awayGoals ?? 0)) * (m.homeTeamId === a ? 1 : -1);
    if (diff > 0) aWins++;
    else if (diff < 0) bWins++;
  }
  return { matches: await listFixtures(where, { take: 6, order: "desc" }), total: all.length, aWins, bWins, draws: all.length - aWins - bWins };
}

export async function getStandings(seasonId: number) {
  const rows = await db.teamSeason.findMany({ where: { seasonId }, include: { team: TEAM }, orderBy: [{ groupName: "asc" }, { position: "asc" }] });
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.groupName, [...(groups.get(r.groupName) ?? []), r]);
  return [...groups].map(([name, table]) => ({ name, table }));
}
export type StandingsGroup = Awaited<ReturnType<typeof getStandings>>[number];

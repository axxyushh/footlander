import type { Competition, Fixture, Team } from "@/generated/prisma/client";

/** Compact fixture used inside player and team responses. */
export function toFixtureSummary(f: Fixture & { homeTeam: Team; awayTeam: Team; competition: Competition }) {
  return {
    id: f.id,
    kickoffAt: f.kickoffAt.toISOString(),
    status: f.status,
    competition: { slug: f.competition.slug, name: f.competition.name },
    home: { slug: f.homeTeam.slug, name: f.homeTeam.name, goals: f.homeGoals },
    away: { slug: f.awayTeam.slug, name: f.awayTeam.name, goals: f.awayGoals },
  };
}

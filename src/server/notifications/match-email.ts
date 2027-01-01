import type { Fixture, Team } from "@/generated/prisma/client";
import { formatMinute } from "@/lib/format";
import type { getFixture } from "../queries/fixtures";
import type { MatchMailData } from "../mail/templates";
import type { MatchEmail } from "./notify";

const HOUR = 3_600_000;
type Full = NonNullable<Awaited<ReturnType<typeof getFixture>>>;
type TeamBits = Pick<Team, "name" | "shortName" | "colour">;
type Basic = Pick<Fixture, "id" | "matchday" | "stage" | "venue" | "kickoffAt" | "isReplay" | "isDemo"> & { homeTeam: TeamBits; awayTeam: TeamBits; competition: { name: string } };

function match(f: Basic): MatchMailData {
  const side = (t: TeamBits) => ({ name: t.name, short: t.shortName, colour: t.colour });
  return {
    competition: f.competition.name, round: f.matchday ? `matchday ${f.matchday}` : f.stage, home: side(f.homeTeam), away: side(f.awayTeam), venue: f.venue,
    kickoffAt: f.kickoffAt.toISOString(), href: `/matches/${f.id}`, note: f.isReplay ? "Replay, not live" : f.isDemo ? "Demo data" : null,
  };
}

export const kickoffEmail = (f: Basic, confirmed: boolean): MatchEmail => ({ template: "kickoff", data: { ...match(f), confirmed }, sendBefore: new Date(Date.now() + 1.5 * HOUR) });

export function fullTimeEmail(f: Full): MatchEmail {
  const goals = f.events.filter((e) => ["GOAL", "PENALTY_GOAL", "OWN_GOAL"].includes(e.type));
  // An incomplete list would credit the wrong story, so scorers appear only when they add up to the score.
  const complete = goals.length === (f.homeGoals ?? 0) + (f.awayGoals ?? 0);
  return {
    template: "fulltime", sendBefore: new Date(Date.now() + 24 * HOUR),
    data: {
      ...match(f), homeGoals: f.homeGoals ?? 0, awayGoals: f.awayGoals ?? 0, homePens: f.homePens, awayPens: f.awayPens,
      scorers: complete ? goals.map((e) => {
        const own = e.type === "OWN_GOAL";
        return { side: (e.teamId === f.homeTeamId) !== own ? "home" as const : "away" as const, name: e.player?.shortName ?? "Unknown", minute: formatMinute(e.minute, e.addedMinute), kind: own ? "own goal" : e.type === "PENALTY_GOAL" ? "pen" : null };
      }) : [],
    },
  };
}

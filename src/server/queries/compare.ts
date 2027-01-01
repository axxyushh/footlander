import { sumRows, type PositionGroupKey, type Totals } from "@/lib/metrics";
import { comparableLine, getPercentiles, getSeasonRows, inScope, playerCards, type PercentileResult, type PlayerCardData, type Scope } from "./players";

export interface CompareEntry {
  card: PlayerCardData;
  totals: Totals;
  /** Per 90 minutes, or null where there are fewer than 90 minutes to divide by. */
  rates: Record<string, number>;
  percentiles: PercentileResult | null;
  seasons: { startYear: number; appearances: number; goals: number; assists: number | null; minutes: number | null }[];
}

export interface Comparison {
  entries: CompareEntry[];
  warnings: string[];
}

export async function comparePlayers(ids: number[], scope: Scope): Promise<Comparison> {
  const cards = await playerCards(ids);
  const entries = await Promise.all(
    cards.map(async (card): Promise<CompareEntry> => {
      const all = await getSeasonRows(card.id);
      const rows = all.filter((r) => inScope(r, scope));
      const totals = sumRows(rows);
      const position: PositionGroupKey = card.position ?? "MIDFIELDER";
      // Percentiles need one competition and season. Use the selected one, else the player's busiest recent league.
      const reference = rows.filter((r) => r.minutes && r.season.competition.kind === "LEAGUE").sort((a, b) => b.startYear - a.startYear || b.appearances - a.appearances)[0] ?? rows.find((r) => r.minutes);
      const years = new Map<number, CompareEntry["seasons"][number]>();
      for (const r of all) {
        const y = years.get(r.startYear) ?? { startYear: r.startYear, appearances: 0, goals: 0, assists: null, minutes: null };
        y.appearances += r.appearances;
        y.goals += r.goals;
        if (r.assists !== null) y.assists = (y.assists ?? 0) + r.assists;
        if (r.minutes !== null) y.minutes = (y.minutes ?? 0) + r.minutes;
        years.set(r.startYear, y);
      }
      return {
        card,
        totals,
        rates: (totals.line.minutes ?? 0) >= 90 ? comparableLine(totals.line, position, totals.cover) : {},
        percentiles: reference ? await getPercentiles(card.id, reference.seasonId, position) : null,
        seasons: [...years.values()].sort((a, b) => a.startYear - b.startYear),
      };
    }),
  );
  const warnings: string[] = [];
  const positions = new Set(entries.map((e) => e.card.position).filter(Boolean));
  if (positions.size > 1) warnings.push(positions.has("GOALKEEPER") ? "Goalkeepers and outfield players share almost no measures. Only playing time and discipline are fair to compare." : "These players play in different positions, so attacking and defending numbers reflect their roles as much as their level.");
  if (new Set(entries.map((e) => e.card.gender)).size > 1) warnings.push("Women's and men's competitions are separate. Compare the percentiles, which rank each player within their own competition.");
  const minutes = entries.map((e) => e.totals.line.minutes ?? 0);
  if (minutes.some((m) => m < 450)) warnings.push("At least one player has under 450 minutes in this selection. Per-90 numbers from so little playing time swing widely.");
  if (new Set(entries.map((e) => `${e.percentiles?.competition}${e.percentiles?.season}`)).size > 1) warnings.push("Percentiles come from different competitions or seasons, named under each player.");
  return { entries, warnings };
}

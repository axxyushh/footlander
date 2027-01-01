import type { Metadata } from "next";
import Link from "next/link";
import { PercentileRadar, SeasonLines } from "@/components/charts/compare-charts";
import { ComparePicker } from "@/components/players/compare-picker";
import { Kit, surnameOf } from "@/components/players/kit";
import { Flag } from "@/components/ui/badges";
import { buttonVariants } from "@/components/ui/button";
import { LinkSelect } from "@/components/ui/link-select";
import { PageHeader, Section } from "@/components/ui/page";
import { DemoTag, EmptyState, Notice } from "@/components/ui/states";
import { ageOn, POSITION_LABEL, seasonText } from "@/lib/format";
import { formatMetric, METRICS } from "@/lib/metrics";
import { cn, plainParams, type SearchParams } from "@/lib/utils";
import { db } from "@/server/db";
import { comparePlayers } from "@/server/queries/compare";
import { getSeasonRows, playerFilters, searchPlayers } from "@/server/queries/players";

export const metadata: Metadata = { title: "Compare players", description: "Put two to four footballers side by side: totals, per-90 rates, percentiles within their own competition, and season by season." };

export default async function ComparePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const slugs = [...new Set((raw.players ?? "").split(",").filter(Boolean))].slice(0, 4);
  const found = await db.player.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, fullName: true } });
  const chosen = slugs.flatMap((s) => found.find((f) => f.slug === s) ?? []);
  const header = (
    <>
      <PageHeader title="Compare players">Totals show how much a player did. Rates per 90 minutes and percentiles show how well, allowing for playing time, position and competition.</PageHeader>
      <ComparePicker players={chosen.map((c) => ({ slug: c.slug, name: c.fullName }))} params={raw} />
    </>
  );
  if (chosen.length < 2) {
    const { players } = await searchPlayers(playerFilters.parse({ sort: "goals", pageSize: 4 }));
    return (
      <div className="wrap">
        {header}
        <EmptyState className="mt-8" title={chosen.length ? "Add one more player" : "Choose two players"} action={players.length >= 2 ? <Link className={buttonVariants({ variant: "secondary", className: "shrink whitespace-normal py-2" })} href={`/compare?players=${players.slice(0, 2).map((p) => p.slug).join(",")}`}>Compare {players[0]!.name} and {players[1]!.name}</Link> : null}>
          Search above, or start from the Compare button on any player.
        </EmptyState>
      </div>
    );
  }
  const scope = { season: Number(raw.season) || undefined, competition: raw.competition };
  const allRows = await Promise.all(chosen.map((c) => getSeasonRows(c.id)));
  // Offer only seasons and competitions every chosen player has, so a selection never empties a column.
  const shared = <T,>(pick: (r: (typeof allRows)[number][number]) => T) => allRows.map((rows) => new Set(rows.map(pick))).reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
  const years = [...shared((r) => r.startYear)].sort((a, b) => b - a);
  const comps = [...shared((r) => r.season.competition.slug)].map((slug) => ({ value: slug, label: allRows[0]!.find((r) => r.season.competition.slug === slug)!.season.competition.name }));
  const { entries, warnings } = await comparePlayers(chosen.map((c) => c.id), scope);
  const names = entries.map((e) => e.card.name);
  const keys = METRICS.filter((m) => entries.some((e) => e.totals.line[m.key] !== undefined) && (!m.only || entries.some((e) => !e.card.position || m.only!.includes(e.card.position))));
  const groups = [...new Set(keys.map((k) => k.group))];
  const best = (values: (number | undefined)[], lower?: boolean) => {
    const known = values.filter((v): v is number => v !== undefined);
    if (known.length < values.length || new Set(known).size < 2) return null;
    return lower ? Math.min(...known) : Math.max(...known);
  };
  const samePosition = new Set(entries.map((e) => e.card.position)).size === 1;
  const radarKeys = METRICS.filter((m) => entries.every((e) => e.percentiles?.rows.some((r) => r.key === m.key))).slice(0, 9);
  const seasons = [...new Set(entries.flatMap((e) => e.seasons.map((s) => s.startYear)))].sort((a, b) => a - b);
  const keeper = entries.every((e) => e.card.position === "GOALKEEPER");
  const columns = { gridTemplateColumns: `minmax(8.5rem, 1.2fr) repeat(${entries.length}, minmax(7rem, 1fr))` };
  return (
    <div className="wrap">
      {header}
      <div className="mt-6 grid max-w-2xl gap-3 sm:grid-cols-2">
        <LinkSelect label="Season" name="season" path="/compare" params={raw} any="All seasons we hold" options={years.map((y) => ({ value: String(y), label: seasonText(y) }))} />
        <LinkSelect label="Competition" name="competition" path="/compare" params={raw} any="All competitions" options={comps} />
      </div>
      {warnings.length ? <div className="mt-6"><Notice title="Read with care"><ul className="list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice></div> : null}

      <div className="scroll-x mt-8" tabIndex={0} role="region" aria-label="Player comparison">
        <div className="min-w-max">
          <div className="grid items-end gap-x-4 border-b border-line-strong pb-4" style={columns}>
            <span />
            {entries.map((e) => (
              <div key={e.card.id} className="text-center">
                <Kit colour={e.card.team?.colour} altColour={e.card.team?.altColour} number={e.card.shirtNumber} surname={surnameOf(e.card.name)} className="mx-auto w-24" />
                <Link href={`/players/${e.card.slug}`} className="mt-2 block font-display text-lg font-semibold leading-tight hover:text-lime">{e.card.name}</Link>
                <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted"><Flag code={e.card.nationalityCode} className="h-3 w-4" />{[e.card.position ? POSITION_LABEL[e.card.position] : null, ageOn(e.card.birthDate)].filter(Boolean).join(", ")}</p>
                <DemoTag show={e.card.isDemo} />
              </div>
            ))}
          </div>
          {groups.map((g) => (
            <div key={g}>
              <h2 className="pb-1 pt-6 text-xl font-semibold">{g}</h2>
              {keys.filter((k) => k.group === g).map((m) => {
                const rate = m.kind === "count" && m.group !== "Playing time";
                const values = entries.map((e) => (e.totals.partial.includes(m.key) || e.totals.partial.includes("minutes") ? undefined : rate ? e.rates[m.key] : e.totals.line[m.key]));
                const top = m.group === "Playing time" || !samePosition ? null : best(values, m.lowerIsBetter);
                return (
                  <div key={m.key} className="grid items-center gap-x-4 border-b border-line py-2" style={columns}>
                    <span className="text-[0.9375rem] text-soft">{m.label}</span>
                    {entries.map((e, i) => (
                      <span key={e.card.id} className="text-center tabular-nums">
                        <span className={cn("font-semibold", top !== null && values[i] === top && "text-lime")}>{formatMetric(m.key, e.totals.line[m.key])}{e.totals.partial.includes(m.key) ? "*" : ""}</span>
                        {rate && values[i] !== undefined ? <span className="block text-sm text-muted">{values[i]!.toFixed(2)} per 90</span> : null}
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">{samePosition ? "Lime marks the better rate, not the bigger total. " : "No winner is marked, because these players do different jobs. "}* Recorded for part of the period only, so no rate is shown.</p>

      <Section title="Percentiles within their own competition">
        {radarKeys.length >= 3 ? (
          <div className="grid items-center gap-8 *:min-w-0 lg:grid-cols-2">
            <PercentileRadar names={names} data={radarKeys.map((m) => ({ metric: m.label.replace(" (xG)", "").replace(" (xA)", ""), ...Object.fromEntries(entries.map((e, i) => [`p${i}`, e.percentiles!.rows.find((r) => r.key === m.key)!.percentile])) }))} />
            <div className="min-w-0">
              <div className="scroll-x" tabIndex={0} role="region" aria-label="Percentile table"><table className="data-table"><thead><tr><th className="text-start">Per 90 percentile</th>{names.map((n) => <th key={n}>{surnameOf(n)}</th>)}</tr></thead>
                <tbody>{radarKeys.map((m) => <tr key={m.key}><td className="text-start text-soft">{m.label}</td>{entries.map((e) => <td key={e.card.id}>{e.percentiles!.rows.find((r) => r.key === m.key)!.percentile}</td>)}</tr>)}</tbody></table></div>
              <ul className="mt-4 space-y-1 text-sm text-muted">{entries.map((e) => <li key={e.card.id}>{e.card.name}: against {e.percentiles!.peers} {POSITION_LABEL[e.card.position ?? "MIDFIELDER"]!.toLowerCase()}s, {e.percentiles!.competition} {e.percentiles!.season}</li>)}</ul>
            </div>
          </div>
        ) : <p className="max-w-prose text-soft">These players do not share enough measures for a fair chart. Percentiles need recorded minutes and at least ten others in the same position and competition.</p>}
      </Section>
      <Section title={keeper ? "Appearances by season" : "Goals by season"}>
        <SeasonLines names={names} label={`${keeper ? "Appearances" : "Goals"} by season for ${names.join(" and ")}`} data={seasons.map((y) => ({ name: seasonText(y), ...Object.fromEntries(entries.map((e, i) => { const s = e.seasons.find((x) => x.startYear === y); return [`p${i}`, s ? (keeper ? s.appearances : s.goals) : null]; })) }))} />
      </Section>
    </div>
  );
}

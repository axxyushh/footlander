import Link from "next/link";
import { GitCompareArrows } from "lucide-react";
import { ageOn, formatMoney, POSITION_LABEL } from "@/lib/format";
import { formatMetric } from "@/lib/metrics";
import type { PlayerCardData } from "@/server/queries/players";
import { Crest, Flag } from "../ui/badges";
import { DemoTag } from "../ui/states";
import { WatchButton } from "../watch-button";
import { Kit, kitColour, surnameOf } from "./kit";
import { Portrait } from "./portrait";
import { Tilt } from "./tilt";

function highlights(p: PlayerCardData): [string, string][] {
  const s = p.stats;
  if (!s) return [];
  const rows: [string, string][] = [["Apps", formatMetric("appearances", s.appearances)]];
  if (p.position === "GOALKEEPER" && s.cleanSheets !== null) rows.push(["Clean sheets", `${s.cleanSheets}${s.whole ? "+" : ""}`]);
  else rows.push(["Goals", String(s.goals)]);
  if (p.position !== "GOALKEEPER") rows.push(["Assists", s.assists === null ? "–" : `${s.assists}${s.whole ? "+" : ""}`]);
  return rows;
}

export function PlayerCard({ player: p, watching, signedIn, period }: { player: PlayerCardData; watching: boolean; signedIn: boolean; period: string }) {
  const age = ageOn(p.birthDate);
  const facts = [age !== null ? `Age ${age}` : null, p.heightCm ? `${p.heightCm} cm` : null, p.marketValue ? formatMoney(p.marketValue) : null].filter(Boolean);
  return (
    <Tilt className="h-full">
      <article className="tilt-body group relative flex h-full flex-col overflow-hidden rounded-panel border border-line bg-surface focus-within:border-lime hover:border-line-strong">
        <div className="relative h-52 overflow-hidden [transform-style:preserve-3d]" style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${kitColour(p.team?.colour, "#2b6a49")} 34%, var(--color-canvas)), var(--color-surface))` }}>
          <svg viewBox="0 0 300 160" preserveAspectRatio="xMidYMid slice" aria-hidden className="tilt-far absolute inset-0 size-full text-white/15">
            <path d="M150 0v160M150 35a45 45 0 1 1 0 90 45 45 0 0 1 0-90" fill="none" stroke="currentColor" />
          </svg>
          <Portrait src={p.photoUrl} name={p.name} className="absolute inset-0 size-full object-cover object-[50%_18%]">
            <div className="tilt-near absolute inset-x-0 -bottom-7 mx-auto w-48">
              <Kit colour={p.team?.colour} altColour={p.team?.altColour} number={p.shirtNumber} surname={surnameOf(p.name)} />
            </div>
          </Portrait>
          {p.isDemo ? <span className="absolute left-3 top-3"><DemoTag show /></span> : null}
        </div>
        <div className="flex flex-1 flex-col p-4">
          <h3 className="text-xl font-semibold">
            <Link href={`/players/${p.slug}`} className="after:absolute after:inset-0 after:z-10 focus-visible:outline-none">
              {p.name}
            </Link>
          </h3>
          <p className="mt-1.5 flex items-center gap-2 text-[0.9375rem] text-soft">
            {p.club !== undefined && (p.club === null || p.team?.name !== p.club) && period === "all seasons" ? (
              <span className="truncate">{p.club ?? "No present club"}</span>
            ) : p.team?.kind === "NATIONAL" ? (
              <span className="truncate">Last seen for {p.team.name}</span>
            ) : p.team ? (
              <>
                <Crest team={p.team} size={18} />
                <span className="truncate">{p.team.name}</span>
              </>
            ) : (
              "Club not in our data"
            )}
          </p>
          <p className="mt-1 flex items-center gap-2 text-[0.9375rem] text-muted">
            <Flag code={p.nationalityCode} name={p.nationality} />
            <span className="truncate">{[p.position ? POSITION_LABEL[p.position] : null, ...facts].filter(Boolean).join(", ") || "Details not recorded"}</span>
          </p>
          <dl className="mt-auto flex flex-wrap gap-x-5 gap-y-2 pt-4" aria-label={`Statistics, ${period}`}>
            {highlights(p).map(([label, value]) => (
              <div key={label}>
                <dd className="font-display text-2xl font-semibold leading-none tabular-nums">{value}</dd>
                <dt className="mt-1 text-[0.8125rem] text-muted">{label}</dt>
              </div>
            ))}
            {p.stats ? null : <p className="text-sm text-muted">No statistics recorded</p>}
          </dl>
          {p.stats && period === "all seasons" ? <p className="mt-3 text-[0.8125rem] leading-snug text-muted">{p.stats.whole ? `Whole career, club and country.${p.position === "GOALKEEPER" ? (p.stats.cleanSheets !== null ? " Clean sheets" : "") : p.stats.assists !== null ? " Assists" : ""}${(p.position === "GOALKEEPER" ? p.stats.cleanSheets : p.stats.assists) !== null ? " in the leagues we hold." : ""}` : "In the competitions we hold, not a whole career."}</p> : null}
        </div>
        <div className="relative z-20 flex border-t border-line">
          <WatchButton entityType="PLAYER" entityId={p.id} name={p.name} initial={watching} signedIn={signedIn} compact />
          <Link href={`/compare?players=${p.slug}`} className="flex min-h-11 flex-1 items-center justify-center gap-2 border-l border-line text-sm font-medium text-muted hover:bg-raised hover:text-text">
            <GitCompareArrows className="size-4" aria-hidden /> Compare<span className="sr-only"> {p.name}</span>
          </Link>
        </div>
        <div className="tilt-light pointer-events-none absolute inset-0" />
      </article>
    </Tilt>
  );
}

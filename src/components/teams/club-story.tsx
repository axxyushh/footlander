import type { Achievement, ClubProfile } from "@/generated/prisma/client";
import { Section } from "@/components/ui/page";
import { formatDay, formatNumber, plural } from "@/lib/format";
import { coverage, trophyOrder } from "@/server/ingest/honours";

interface Club { name: string; countryCode: string | null; foundedYear: number | null; city: string | null; stadium: string | null; stadiumCapacity: number | null; profile: ClubProfile | null; achievements: Achievement[] }

const Paragraphs = ({ text }: { text: string }) => (
  <div className="max-w-prose space-y-4 leading-relaxed text-soft [overflow-wrap:anywhere]">
    {text.split("\n\n").map((p, i) => (p.startsWith("## ") ? <h3 key={i} className="pt-3 text-lg font-semibold text-text">{p.slice(3)}</h3> : <p key={i}>{p}</p>))}
  </div>
);

/** What a club is: its story, its details and what it has won. */
export function ClubStory({ team }: { team: Club }) {
  const p = team.profile;
  const details = [
    ["Full name", p?.fullName], ["Nickname", p?.nickname], ["Founded", p?.founded ?? team.foundedYear], ["Dissolved", p?.dissolved], ["City", team.city], ["Ground", p?.ground ?? team.stadium],
    ["Capacity", p?.capacity ?? (team.stadiumCapacity ? formatNumber(team.stadiumCapacity) : null)], ["Owner", p?.owner], ["President or chair", p?.president], ["Manager", p?.coach],
  ].filter(([, v]) => v);
  const site = p?.website && /^https?:\/\//.test(p.website) ? p.website : null;
  const titles = [...Map.groupBy(team.achievements.filter((a) => a.kind === "TROPHY"), (a) => a.title)].sort(([a], [b]) => trophyOrder(a) - trophyOrder(b));
  const known = coverage(team.countryCode);
  const limits = !known.league
    ? "We hold European and world trophies for this club. We have no checked list of winners for its country yet."
    : known.cups ? "League titles, national cups, and European and world trophies. Regional, lower-division and friendly tournaments are left out." : "League titles, and European and world trophies. We have no checked list of this country's cup winners yet.";
  return (
    <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1.400fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <Section title={`About ${team.name}`}>
          {p?.about ? <Paragraphs text={p.about} /> : <p className="text-soft">We have no article matched to this club yet.</p>}
        </Section>
        {p?.history ? <Section title="History"><Paragraphs text={p.history} /></Section> : null}
        {p ? (
          <p className="mb-8 max-w-prose text-sm text-muted">
            Text from <a href={p.pageUrl} className="link" rel="noopener">Wikipedia, {p.pageTitle}</a>, shortened, under <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link" rel="noopener license">CC BY-SA 4.0</a>. Read on {formatDay(p.fetchedAt.toISOString())}.
          </p>
        ) : null}
      </div>
      <div className="min-w-0 max-lg:order-first">
        <Section title="Titles">
          {titles.length ? (
            <ul className="border-t border-line">
              {titles.map(([title, won]) => (
                <li key={title} className="grid grid-cols-[3.250rem_minmax(0,1fr)] gap-x-4 border-b border-line py-4">
                  <span className="text-center font-display text-4xl font-semibold leading-none tabular-nums text-lime">{won.length}</span>
                  <div><h3 className="font-semibold"><span className="sr-only">{plural(won.length, "win", "wins")}: </span>{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted">{won.map((w) => w.label ?? w.year).join(", ")}</p></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-soft">None found in the competitions we track.</p>}
          <p className="mt-4 text-sm text-muted">{limits}</p>
        </Section>
        {details.length || site ? (
          <Section title="Club details">
            <dl className="border-t border-line">
              {details.map(([k, v]) => <div key={k as string} className="grid grid-cols-[8.500rem_minmax(0,1fr)] gap-4 border-b border-line py-2.5"><dt className="text-muted">{k}</dt><dd className="font-medium [overflow-wrap:anywhere]">{v}</dd></div>)}
              {site ? <div className="grid grid-cols-[8.500rem_minmax(0,1fr)] gap-4 border-b border-line py-2.5"><dt className="text-muted">Website</dt><dd className="[overflow-wrap:anywhere]"><a href={site} className="link" rel="noopener nofollow">{new URL(site).hostname.replace(/^www\./, "")}</a></dd></div> : null}
            </dl>
          </Section>
        ) : null}
      </div>
    </div>
  );
}

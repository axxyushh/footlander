import type { Metadata } from "next";
import Link from "next/link";
import { FixtureRow } from "@/components/match/fixture-row";
import { PlayerCard } from "@/components/players/player-card";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { Crest, Flag } from "@/components/ui/badges";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Section } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { WatchButton } from "@/components/watch-button";
import { getViewer } from "@/server/auth/viewer";
import { getWatchlist } from "@/server/queries/watchlist";

export const metadata: Metadata = { title: "Watchlist", robots: { index: false } };

export default async function WatchlistPage() {
  const viewer = await getViewer();
  if (!viewer) return <SignInPrompt title="Watchlist" text="Keep the players, teams, competitions and matches you care about together, and get told when something happens." next="/watchlist" />;
  const w = await getWatchlist(viewer.id);
  return (
    <div className="wrap">
      <PageHeader title="Watchlist">You get a notification when anything here kicks off, scores or finishes.</PageHeader>
      {w.count === 0 ? <EmptyState title="Nothing here yet" action={<Link href="/players" className={buttonVariants()}>Find a player</Link>}>Press Watch on any player, team, competition or match.</EmptyState> : null}
      {w.upcoming.length ? <Section title="Coming up for your teams"><div className="grid gap-x-10 lg:grid-cols-2">{w.upcoming.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />)}</div></Section> : null}
      {w.fixtures.length ? <Section title="Matches"><div className="grid gap-x-10 lg:grid-cols-2">{w.fixtures.map((f) => <FixtureRow key={f.id} f={f} showDate showCompetition />)}</div></Section> : null}
      {w.players.length ? <Section title="Players"><div className="grid gap-5 min-[480px]:grid-cols-2 md:grid-cols-3 2xl:grid-cols-4">{w.players.map((p) => <PlayerCard key={p.id} player={p} watching signedIn period="all seasons" />)}</div></Section> : null}
      {([["Teams", "TEAM", "teams", w.teams], ["Competitions", "COMPETITION", "competitions", w.competitions]] as const).map(([title, type, path, list]) =>
        list.length ? (
          <Section key={title} title={title}>
            <ul className="grid gap-x-10 border-t border-line sm:grid-cols-2">
              {list.map((x) => <li key={x.id} className="flex items-center gap-4 border-b border-line py-2.5"><Link href={`/${path}/${x.slug}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 font-medium hover:text-lime">{"colour" in x ? <Crest team={x} size={26} /> : <Flag code={x.countryCode} />}<span className="truncate">{x.name}</span></Link><span className="w-32"><WatchButton entityType={type} entityId={x.id} name={x.name} initial signedIn compact /></span></li>)}
            </ul>
          </Section>
        ) : null,
      )}
    </div>
  );
}

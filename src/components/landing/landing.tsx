import Link from "next/link";
import { env } from "@/lib/env";
import { formatNumber } from "@/lib/format";
import { listFixtures, listLive } from "@/server/queries/fixtures";
import { counts } from "@/server/queries/home";
import { buttonVariants } from "../ui/button";
import { Scoreboard } from "./scoreboard";

/** What a visitor without an account sees: the scores of matches being played, and what an account opens. */
export async function Landing() {
  const [live, next, total] = await Promise.all([listLive(), listFixtures({ status: "SCHEDULED", isReplay: false, kickoffAt: { gte: new Date() } }, { take: 4 }), counts()]);
  const feed = Boolean(env().API_FOOTBALL_KEY || env().FOOTBALL_DATA_KEY);
  const inside = [
    ["Every club", "Its story, its titles, its squad and how the season is going."],
    ["Every player", total.players ? `${formatNumber(total.players)} players, with goals, seasons and career moves.` : "Goals, seasons and career moves."],
    ["The whole match", "Who scored and when, line-ups, statistics and the table it changes."],
    ["Your team", "Follow clubs, pick a favourite, and get an email at kick-off and full time."],
    ["Fantasy", "Pick a squad each gameweek and run a league with friends. Free to play."],
    ["Other fans", "Predict scores, vote in polls and talk about the match."],
  ] as const;
  return (
    <>
      <section className="relative overflow-hidden border-b border-line bg-pitch-ink">
        <svg viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 size-full text-pitch/30">
          <path d="M600 0v600M600 190a110 110 0 1 1 0 220 110 110 0 0 1 0-220M0 130h150v340H0M1200 130h-150v340h150" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <div className="wrap relative py-12 sm:py-16">
          <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">Live scores</h1>
          <p className="mt-3 max-w-xl text-lg text-soft">Free for everyone, as they happen. The rest of Footlander opens with an account.</p>
          <div className="mt-8">
            <Scoreboard initial={live} next={next} feed={feed} />
          </div>
        </div>
      </section>
      <section className="wrap py-14">
        <h2 className="max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">See what is behind the score</h2>
        <dl className="mt-8 grid gap-x-12 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
          {inside.map(([title, text]) => <div key={title} className="border-b border-line py-5"><dt className="text-lg font-semibold">{title}</dt><dd className="mt-1 text-soft">{text}</dd></div>)}
        </dl>
        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link href="/sign-up" className={buttonVariants()}>Create a free account</Link>
          <Link href="/sign-in" className={buttonVariants({ variant: "secondary" })}>I have an account</Link>
        </div>
      </section>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Composer } from "@/components/community/composer";
import { Post } from "@/components/community/post";
import { PageHeader, Pagination, TabLinks } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { formatDay } from "@/lib/format";
import { plainParams, withParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { feed } from "@/server/community/service";
import { db } from "@/server/db";
import { listFixtures } from "@/server/queries/fixtures";

export const metadata: Metadata = { title: "Community", description: "Talk about matches and competitions, run polls and predict scores." };
const SIZE = 20;

export default async function CommunityPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const viewer = await getViewer();
  const fixtureId = Number(raw.fixture) || undefined;
  const competitionId = Number(raw.competition) || undefined;
  const following = raw.tab === "following";
  const page = Math.max(1, Number(raw.page) || 1);
  const [{ posts, total }, [fixture], competitions, upcoming] = await Promise.all([
    feed(viewer, { fixtureId, competitionId, following, page, pageSize: SIZE }),
    fixtureId ? listFixtures({ id: fixtureId }) : [],
    db.competition.findMany({ select: { id: true, name: true }, orderBy: [{ tier: "asc" }, { name: "asc" }] }),
    viewer ? listFixtures({ status: "SCHEDULED", isReplay: false, kickoffAt: { gte: new Date() }, competition: { tier: 1 } }, { take: 40 }) : [],
  ]);
  const label = (f: { home: { name: string }; away: { name: string }; kickoffAt: string }) => `${f.home.name} v ${f.away.name}, ${formatDay(f.kickoffAt)}`;
  return (
    <div className="wrap">
      <div className="mx-auto max-w-3xl">
        <PageHeader title={fixture ? "Match talk" : "Community"}>{fixture ? <Link href={`/matches/${fixture.id}`} className="link">{label(fixture)}</Link> : "Match talk, polls and predictions from other fans."}</PageHeader>
        <Composer key={fixture?.id ?? "all"} signedIn={Boolean(viewer)} fixture={fixture ? { id: fixture.id, label: label(fixture), open: fixture.status === "SCHEDULED" && new Date(fixture.kickoffAt) > new Date() } : null} competitions={competitions} upcoming={upcoming.map((f) => ({ id: f.id, label: label(f) }))} />
        {!fixture ? <div className="mt-4"><TabLinks label="Feed" items={[{ href: "/community", text: "Everything", active: !following }, { href: "/community?tab=following", text: "Following", active: following }]} /></div> : null}
        {posts.length ? posts.map((p) => <Post key={p.id} post={p} signedIn={Boolean(viewer)} />) : (
          <EmptyState title={following ? "Nothing from people you follow" : "No posts yet"} className="mt-6 border-t-0">
            {following ? (viewer ? "Follow fans, teams or players and their posts and match talk collect here." : <><Link href="/sign-in?next=/community" className="link">Sign in</Link> to follow people and teams.</>) : "Start the conversation with the first one."}
          </EmptyState>
        )}
        <Pagination path="/community" params={raw} page={page} pageCount={Math.ceil(total / SIZE)} />
        {fixture ? <p className="mt-6"><Link className="link text-soft" href={withParams("/community", {}, {})}>All community posts</Link></p> : null}
      </div>
    </div>
  );
}

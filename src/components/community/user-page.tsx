import Link from "next/link";
import type { ReactNode } from "react";
import type { User } from "@/generated/prisma/client";
import { formatDay, plural } from "@/lib/format";
import { db } from "@/server/db";
import { feed } from "@/server/community/service";
import { myClubs } from "@/server/queries/my-clubs";
import { authMode } from "@/lib/env";
import { ChangePhoto } from "../account/change-photo";
import { UserPhoto } from "../account/user-photo";
import { ClubManager } from "../account/club-manager";
import { FollowedClubs } from "../teams/followed-clubs";
import { Crest } from "../ui/badges";
import { Section } from "../ui/page";
import { EmptyState, Tag } from "../ui/states";
import { BlockButton } from "./block-button";
import { FollowButton } from "./follow-button";
import { Post } from "./post";

export async function UserPage({ user, viewer, actions }: { user: User; viewer: User | null; actions?: ReactNode }) {
  const own = viewer?.id === user.id;
  const [{ posts, total }, followers, following, isFollowing, blocked, fantasy, clubs] = await Promise.all([
    feed(viewer, { authorId: user.id, pageSize: 15 }),
    db.follow.count({ where: { targetType: "USER", targetId: user.id } }),
    db.follow.count({ where: { userId: user.id } }),
    viewer && !own ? db.follow.count({ where: { userId: viewer.id, targetType: "USER", targetId: user.id } }) : 0,
    viewer && !own ? db.block.count({ where: { blockerId: viewer.id, blockedId: user.id } }) : 0,
    db.fantasyTeam.findMany({ where: { userId: user.id }, include: { game: true, scores: true } }),
    myClubs(user),
  ]);
  const favourite = clubs.find((c) => c.favourite);
  return (
    <div className="wrap">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4 border-b border-line py-10">
        {own && authMode() === "clerk" ? <ChangePhoto name={user.displayName} photoUrl={user.photoUrl} size={88} /> : <UserPhoto name={user.displayName} photoUrl={user.photoUrl} size={88} className="bg-pitch" />}
        <div className="min-w-0 flex-[1_1_14rem]">
          <h1 className="flex flex-wrap items-center gap-3 text-4xl font-semibold">{user.displayName}{user.role !== "USER" ? <Tag>{user.role === "ADMIN" ? "Admin" : "Moderator"}</Tag> : null}</h1>
          <p className="text-muted">@{user.handle}, joined {formatDay(user.createdAt.toISOString())}</p>
          {user.bio ? <p className="mt-2 max-w-prose text-soft">{user.bio}</p> : null}
          {favourite ? <p className="mt-2 flex items-center gap-2"><Crest team={favourite} size={22} /><span className="text-muted">Favourite club</span><Link href={`/teams/${favourite.slug}`} className="link font-semibold">{favourite.name}</Link></p> : null}
          <p className="mt-2 text-soft">{plural(total, "post")}, {plural(followers, "follower")}, following {following}</p>
        </div>
        <div className="flex flex-wrap gap-2">{actions}{!own ? <><FollowButton targetType="USER" targetId={user.id} name={user.displayName} initial={Boolean(isFollowing)} signedIn={Boolean(viewer)} />{viewer ? <BlockButton userId={user.id} name={user.displayName} blocked={Boolean(blocked)} /> : null}</> : null}</div>
      </header>
      <Section title={own ? "Your clubs" : "Clubs"}>{own ? <ClubManager clubs={clubs} /> : clubs.length ? <FollowedClubs clubs={clubs} /> : <p className="text-soft">{user.displayName} does not follow a club yet.</p>}</Section>
      <div className="grid gap-x-14 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Section title="Posts">{posts.length ? posts.map((p) => <Post key={p.id} post={p} signedIn={Boolean(viewer)} />) : <EmptyState title="No posts">{own ? "Posts you write in Community appear here." : `${user.displayName} has not posted yet.`}</EmptyState>}</Section>
        <Section title="Fantasy">{fantasy.length ? <ul className="border-t border-line">{fantasy.map((t) => <li key={t.id} className="flex justify-between gap-4 border-b border-line py-3"><span><span className="font-medium">{t.name}</span><span className="block text-sm text-muted">{t.game.name}</span></span><span className="font-display text-xl font-semibold">{t.scores.reduce((s, x) => s + x.points, 0)} pts</span></li>)}</ul> : <p className="text-soft">No fantasy team.</p>}</Section>
      </div>
    </div>
  );
}

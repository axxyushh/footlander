"use client";

import { Flag as FlagIcon, Flame, Laugh, MessageSquare, MoreHorizontal, ThumbsUp, Trash2, UserX, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { plural, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FeedPost } from "@/server/community/service";
import { FixtureRow } from "../match/fixture-row";
import { Button } from "../ui/button";
import { Dialog, DialogContent } from "../ui/dialog";
import { Tag } from "../ui/states";
import { useToast } from "../ui/toast";

const REACTIONS = [["LIKE", ThumbsUp, "Like"], ["FIRE", Flame, "Fire"], ["LAUGH", Laugh, "Funny"], ["SHOCK", Zap, "Wow"]] as const;
const REASONS = ["Spam", "Abuse or harassment", "Hate", "Misinformation", "Something else"] as const;

export function ReportDialog({ open, onOpenChange, target }: { open: boolean; onOpenChange: (o: boolean) => void; target: { postId?: string; commentId?: string } }) {
  const toast = useToast();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Report this" description="A moderator will look at it. The author is not told who reported them.">
        <ul className="grid gap-2">
          {REASONS.map((reason) => (
            <li key={reason}>
              <Button variant="secondary" className="w-full !justify-start" onClick={async () => {
                onOpenChange(false);
                try {
                  await api("/api/v1/reports", { body: { ...target, reason } });
                  toast("Reported. Thank you.");
                } catch (err) {
                  toast(errorText(err), "bad");
                }
              }}>{reason}</Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function Post({ post, signedIn, full }: { post: FeedPost; signedIn: boolean; full?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [reactions, setReactions] = useState(post.reactions);
  const [mine, setMine] = useState(post.myReaction);
  const [options, setOptions] = useState(post.options);
  const [vote, setVote] = useState(post.myVote);
  const [reporting, setReporting] = useState(false);
  const [gone, setGone] = useState(false);
  const [, start] = useTransition();
  const needUser = () => {
    if (!signedIn) router.push(`/sign-in?next=/community/${post.id}`);
    return !signedIn;
  };
  const react = (kind: (typeof REACTIONS)[number][0]) => {
    if (needUser()) return;
    const [was, before] = [mine, reactions];
    const next = was === kind ? null : kind;
    setMine(next);
    setReactions({ ...before, ...(was ? { [was]: before[was] - 1 } : {}), ...(next ? { [next]: before[next] + (was === next ? 0 : 1) } : {}) });
    start(async () => {
      try {
        await api(`/api/v1/posts/${post.id}/reaction`, { method: "PUT", body: { kind: next } });
      } catch (err) {
        setMine(was);
        setReactions(before);
        toast(errorText(err), "bad");
      }
    });
  };
  const choose = (optionId: string) => {
    if (needUser() || vote === optionId) return;
    const [was, before] = [vote, options];
    setVote(optionId);
    setOptions(before.map((o) => ({ ...o, votes: o.votes + (o.id === optionId ? 1 : 0) - (o.id === was ? 1 : 0) })));
    start(async () => {
      try {
        await api(`/api/v1/posts/${post.id}/vote`, { method: "PUT", body: { optionId } });
      } catch (err) {
        setVote(was);
        setOptions(before);
        toast(errorText(err), "bad");
      }
    });
  };
  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      setGone(true);
      toast(done);
      if (full) router.push("/community");
      else router.refresh();
    } catch (err) {
      toast(errorText(err), "bad");
    }
  };
  if (gone) return null;
  const votes = options.reduce((s, o) => s + o.votes, 0);
  const item = "flex min-h-11 cursor-pointer items-center gap-3 px-4 outline-none data-[highlighted]:bg-line";
  return (
    <article className="border-b border-line py-5">
      <header className="flex items-start gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-pitch-deep font-display font-semibold">{post.author.displayName[0]?.toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2"><Link href={`/u/${post.author.handle}`} className="truncate font-semibold hover:text-lime">{post.author.displayName}</Link>{post.author.role !== "USER" ? <Tag>Moderator</Tag> : null}<span className="truncate text-sm text-muted">@{post.author.handle}</span></p>
          <p className="text-sm text-muted"><Link href={`/community/${post.id}`} className="hover:text-text" suppressHydrationWarning>{timeAgo(post.createdAt)}</Link>{post.competition ? <> in <Link href={`/competitions/${post.competition.slug}`} className="link">{post.competition.name}</Link></> : null}</p>
        </div>
        {signedIn ? (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger aria-label="Post options" className="grid size-11 place-items-center rounded-control text-muted hover:bg-raised hover:text-text"><MoreHorizontal className="size-5" aria-hidden /></DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="end" className="z-50 min-w-52 rounded-panel border border-line-strong bg-raised py-1 shadow-pop">
                {post.isMine ? (
                  <DropdownMenu.Item className={cn(item, "text-red")} onSelect={() => void act(() => api(`/api/v1/posts/${post.id}`, { method: "DELETE" }), "Post deleted.")}><Trash2 className="size-4" aria-hidden /> Delete post</DropdownMenu.Item>
                ) : (
                  <>
                    <DropdownMenu.Item className={item} onSelect={() => setReporting(true)}><FlagIcon className="size-4" aria-hidden /> Report</DropdownMenu.Item>
                    <DropdownMenu.Item className={item} onSelect={() => void act(() => api("/api/v1/blocks", { method: "PUT", body: { userId: post.author.id, blocked: true } }), `${post.author.displayName} is blocked. You no longer see each other's posts.`)}><UserX className="size-4" aria-hidden /> Block @{post.author.handle}</DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ) : null}
      </header>
      <p className="mt-3 max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{post.body}</p>
      {post.kind === "POLL" ? (
        <div className="mt-4 grid max-w-lg gap-2" role="group" aria-label="Poll">
          {options.map((o) => {
            const share = votes ? Math.round((100 * o.votes) / votes) : 0;
            return (
              <button key={o.id} type="button" aria-pressed={vote === o.id} onClick={() => choose(o.id)} className={cn("relative flex min-h-11 items-center justify-between gap-4 overflow-hidden rounded-control border px-3.5 text-left", vote === o.id ? "border-lime" : "border-line-strong hover:border-soft")}>
                {vote ? <span aria-hidden className="absolute inset-y-0 left-0 bg-pitch-deep transition-[width]" style={{ width: `${share}%` }} /> : null}
                <span className="relative min-w-0 [overflow-wrap:anywhere]">{o.label}</span>{vote ? <span className="relative tabular-nums text-soft">{share}%</span> : null}
              </button>
            );
          })}
          <p className="text-sm text-muted">{plural(votes, "vote")}{vote ? "" : ". Vote to see the result"}</p>
        </div>
      ) : null}
      {post.fixture ? (
        <div className="mt-4 max-w-lg border-t border-line">
          <FixtureRow f={post.fixture} showDate showCompetition />
          {post.homePick !== null ? <p className="pt-2.5">Prediction: <strong className="font-display text-lg tabular-nums">{post.homePick}–{post.awayPick}</strong>{post.fixture.status === "FINISHED" ? <span className="text-muted"> {post.homePick === post.fixture.homeGoals && post.awayPick === post.fixture.awayGoals ? "Exactly right" : Math.sign(post.homePick - post.awayPick!) === Math.sign((post.fixture.homeGoals ?? 0) - (post.fixture.awayGoals ?? 0)) ? "Right result, wrong score" : "Not this time"}</span> : null}</p> : null}
        </div>
      ) : null}
      <footer className="mt-3 flex flex-wrap items-center gap-1">
        {REACTIONS.map(([kind, Icon, label]) => (
          <button key={kind} type="button" aria-pressed={mine === kind} aria-label={`${label}, ${reactions[kind]}`} onClick={() => react(kind)} className={cn("flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-control px-2.5 text-sm tabular-nums hover:bg-raised", mine === kind ? "text-lime" : "text-muted")}><Icon className="size-4" aria-hidden />{reactions[kind] || ""}</button>
        ))}
        {full ? null : <Link href={`/community/${post.id}`} className="ml-auto flex min-h-11 items-center gap-2 rounded-control px-2.5 text-sm text-muted hover:bg-raised hover:text-text"><MessageSquare className="size-4" aria-hidden />{post.comments ? plural(post.comments, "reply", "replies") : "Reply"}</Link>}
      </footer>
      <ReportDialog open={reporting} onOpenChange={setReporting} target={{ postId: post.id }} />
    </article>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { plural, timeAgo } from "@/lib/format";
import type { CommentDto } from "@/server/community/service";
import { UserPhoto } from "../account/user-photo";
import { Button } from "../ui/button";
import { Field, Textarea } from "../ui/field";
import { ReportDialog } from "./post";

export function Comments({ postId, comments, signedIn }: { postId: string; comments: CommentDto[]; signedIn: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="py-6">
      <h2 className="text-2xl font-semibold">{comments.length ? plural(comments.length, "reply", "replies") : "No replies yet"}</h2>
      {signedIn ? (
        <form className="mt-4" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            try {
              await api(`/api/v1/posts/${postId}/comments`, { body: { body } });
              setBody("");
              router.refresh();
            } catch (err) {
              setError(errorText(err));
            }
          });
        }}>
          <Field label="Your reply"><Textarea value={body} maxLength={500} required rows={2} className="min-h-20" onChange={(e) => setBody(e.target.value)} /></Field>
          {error ? <p role="alert" className="mt-2 text-red">{error}</p> : null}
          <Button type="submit" className="mt-3" disabled={pending || !body.trim()}>{pending ? "Sending…" : "Reply"}</Button>
        </form>
      ) : <p className="mt-2 text-soft"><Link href={`/sign-in?next=/community/${postId}`} className="link">Sign in</Link> to reply.</p>}
      <ul className="mt-6">
        {comments.map((c) => (
          <li key={c.id} className="border-t border-line py-4">
            <p className="flex flex-wrap items-center gap-x-2 text-sm"><UserPhoto name={c.author.displayName} photoUrl={c.author.photoUrl} size={28} /><Link href={`/u/${c.author.handle}`} className="text-base font-semibold hover:text-lime">{c.author.displayName}</Link><span className="text-muted" suppressHydrationWarning>{timeAgo(c.createdAt)}</span>{signedIn && !c.isMine ? <button type="button" onClick={() => setReporting(c.id)} className="ml-auto min-h-11 px-2 text-muted hover:text-text">Report</button> : null}</p>
            <p className="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{c.body}</p>
          </li>
        ))}
      </ul>
      <ReportDialog open={reporting !== null} onOpenChange={(o) => !o && setReporting(null)} target={{ commentId: reporting ?? undefined }} />
    </section>
  );
}

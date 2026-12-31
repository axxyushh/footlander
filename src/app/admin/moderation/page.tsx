import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModerationActions } from "@/components/community/moderation-actions";
import { PageHeader, Section } from "@/components/ui/page";
import { EmptyState, Tag } from "@/components/ui/states";
import { formatDay, plural, timeAgo } from "@/lib/format";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Moderation", robots: { index: false } };

export default async function ModerationPage() {
  const viewer = await getViewer();
  // Not "forbidden": people without the role should not learn that the page exists.
  if (!viewer || viewer.role === "USER") notFound();
  const include = { include: { author: { select: { handle: true, displayName: true, suspendedUntil: true } } } } as const;
  const [reports, log, identity, runs] = await Promise.all([
    db.report.findMany({ where: { status: "OPEN" }, include: { post: include, comment: include }, orderBy: { createdAt: "asc" }, take: 200 }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { actor: { select: { handle: true } } } }),
    db.identityCandidate.findMany({ where: { resolved: false }, orderBy: { score: "desc" }, take: 25, include: { player: { select: { slug: true, fullName: true, birthDate: true, nationality: true } }, candidate: { select: { slug: true, fullName: true, birthDate: true, nationality: true } } } }),
    db.syncRun.findMany({ orderBy: { startedAt: "desc" }, take: 8 }),
  ]);
  const cases = [...Map.groupBy(reports, (r) => r.postId ?? r.commentId!).values()];
  const who = (p: { fullName: string; birthDate: Date | null; nationality: string | null }) => `${p.fullName}${p.nationality ? `, ${p.nationality}` : ""}${p.birthDate ? `, born ${formatDay(p.birthDate.toISOString())}` : ""}`;
  return (
    <div className="wrap">
      <PageHeader title="Moderation">{plural(cases.length, "case")} waiting, oldest first.</PageHeader>
      {cases.length ? (
        <ul className="border-t border-line">
          {cases.map((list) => {
            const r = list[0]!;
            const item = r.post ?? r.comment!;
            return (
              <li key={r.id} className="border-b border-line py-5">
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted">{r.post ? "Post" : "Reply"} by @{item.author.handle}, first reported {timeAgo(r.createdAt.toISOString())} <Tag>{plural(list.length, "report")}</Tag>{item.hiddenAt ? <Tag tone="rumour">Hidden for now</Tag> : null}</p>
                <p className="my-3 max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{item.body}</p>
                <p className="mb-3 text-sm text-soft">Reasons: {[...new Set(list.map((x) => x.reason))].join(", ")}</p>
                <ModerationActions reportId={r.id} hidden={item.hiddenAt !== null} />
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="Nothing to review">Reported posts and replies appear here.</EmptyState>}
      <Section title="Possible duplicate players">
        {identity.length ? <ul className="divide-y divide-line border-y border-line">{identity.map((c) => <li key={c.id} className="grid gap-x-6 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4rem]"><a className="link" href={`/players/${c.player.slug}`}>{who(c.player)}</a><a className="link" href={`/players/${c.candidate.slug}`}>{who(c.candidate)}</a><span className="tabular-nums text-muted">{Math.round(c.score * 100)}%</span><span className="text-sm text-muted sm:col-span-3">{c.reasons.join(", ")}</span></li>)}</ul> : <p className="text-soft">None.</p>}
      </Section>
      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="Data syncs"><ul className="divide-y divide-line border-y border-line">{runs.map((r) => <li key={r.id} className="flex justify-between gap-4 py-2.5"><span>{r.providerKey}, {r.job}</span><span className={r.status === "FAILED" ? "text-red" : "text-muted"}>{r.status.toLowerCase()}, {timeAgo(r.startedAt.toISOString())}</span></li>)}</ul></Section>
        <Section title="Audit log">{log.length ? <ul className="divide-y divide-line border-y border-line">{log.map((l) => <li key={l.id} className="py-2.5"><span className="font-medium">{l.action}</span> <span className="text-muted">{l.target}, {l.actor ? `@${l.actor.handle}` : "system"}, {timeAgo(l.createdAt.toISOString())}</span></li>)}</ul> : <p className="text-soft">Empty.</p>}</Section>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { MarkAllRead } from "@/components/account/mark-read";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pagination } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { timeAgo } from "@/lib/format";
import { plainParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };
const SIZE = 30;

export default async function NotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await getViewer();
  if (!viewer) return <SignInPrompt title="Notifications" text="Kick-offs, goals, red cards and results for everything on your watchlist." next="/notifications" />;
  const raw = await plainParams(searchParams);
  const page = Math.max(1, Number(raw.page) || 1);
  const where = { userId: viewer.id };
  const [rows, total, unread] = await Promise.all([db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: SIZE, skip: (page - 1) * SIZE }), db.notification.count({ where }), db.notification.count({ where: { ...where, readAt: null } })]);
  return (
    <div className="wrap">
      <PageHeader title="Notifications" aside={<div className="flex flex-wrap gap-2">{unread ? <MarkAllRead /> : null}<Link href="/settings" className={buttonVariants({ variant: "ghost" })}>Choose what you get</Link></div>} />
      {rows.length ? (
        <ul className="border-t border-line">
          {rows.map((n) => (
            <li key={n.id} className="border-b border-line">
              <Link href={n.href ?? "/notifications"} className="grid min-h-16 grid-cols-[0.625rem_minmax(0,1fr)_auto] items-center gap-4 px-1 py-3 hover:bg-surface">
                <span className={n.readAt ? undefined : "size-2.5 rounded-full bg-lime"}>{n.readAt ? null : <span className="sr-only">Unread</span>}</span>
                <span className="min-w-0"><span className={n.readAt ? "text-soft" : "font-semibold"}>{n.title}</span><span className="block text-soft">{n.body}</span></span>
                <span className="text-sm text-muted">{timeAgo(n.createdAt.toISOString())}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="All quiet" action={<Link href="/watchlist" className={buttonVariants({ variant: "secondary" })}>Open your watchlist</Link>}>When a match, team or player on your watchlist does something, you will read about it here.</EmptyState>}
      <Pagination path="/notifications" params={raw} page={page} pageCount={Math.ceil(total / SIZE)} />
    </div>
  );
}

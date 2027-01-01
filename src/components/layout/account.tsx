import Link from "next/link";
import { Bell } from "lucide-react";
import { authMode } from "@/lib/env";
import { db } from "@/server/db";
import { getViewer } from "@/server/auth/viewer";
import { buttonVariants } from "../ui/button";
import { MemberButton } from "./member-button";

export async function Account() {
  const mode = authMode();
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <Link href="/sign-in" className={buttonVariants({ variant: "primary", size: "small" })}>
        Sign in
      </Link>
    );
  }
  const unread = await db.notification.count({ where: { userId: viewer.id, readAt: null } });
  return (
    <div className="flex items-center gap-1">
      <Link href="/notifications" className="relative grid size-11 place-items-center rounded-control text-soft hover:bg-raised hover:text-text" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
        <Bell className="size-5" aria-hidden />
        {unread ? <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-lime px-1 text-[0.6875rem] font-bold leading-4 text-lime-ink">{Math.min(unread, 99)}</span> : null}
      </Link>
      {mode === "clerk" ? (
        <MemberButton name={viewer.displayName} photoUrl={viewer.photoUrl} />
      ) : (
        <Link href="/profile" aria-label="Your profile" className="grid size-9 place-items-center rounded-full bg-pitch font-display font-semibold text-white pointer-coarse:size-11">
          {viewer.displayName[0]?.toUpperCase()}
        </Link>
      )}
    </div>
  );
}

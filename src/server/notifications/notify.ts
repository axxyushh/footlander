import type { EntityType, NotificationType } from "@/generated/prisma/client";
import { db } from "../db";
import { queueMail } from "../mail/outbox";
import type { FullTimeMailData, MatchMailData } from "../mail/templates";

export type MatchEmail = { sendBefore: Date } & ({ template: "kickoff"; data: MatchMailData } | { template: "fulltime"; data: FullTimeMailData });

export interface Announcement {
  type: NotificationType;
  /** Unique per thing announced, so a re-delivered event never notifies twice. */
  dedupeKey: string;
  title: string;
  body: string;
  href: string;
  /** Present when this can also be emailed. */
  email?: MatchEmail;
}

export type Target = { entityType: EntityType; entityId: number };

/** Notifies everyone watching any of the targets, once each, according to their preferences. */
export async function announce(message: Announcement, targets: Target[]): Promise<number> {
  if (targets.length === 0) return 0;
  const watchers = await db.watchlistItem.findMany({ where: { OR: targets }, select: { emailUpdates: true, watchlist: { select: { userId: true } } } });
  const ids = (list: typeof watchers) => [...new Set(list.map((w) => w.watchlist.userId))];
  return deliver(message, ids(watchers), ids(watchers.filter((w) => w.emailUpdates)));
}

/** `askedForEmail` switched emails on for this very match or club. The general setting adds everyone else who wants them. */
export async function deliver(message: Announcement, userIds: string[], askedForEmail: string[] = []): Promise<number> {
  if (userIds.length === 0) return 0;
  const { email, ...note } = message;
  const prefs = new Map((await db.notificationPreference.findMany({ where: { userId: { in: userIds }, type: message.type } })).map((p) => [p.userId, p]));
  const inApp = userIds.filter((id) => prefs.get(id)?.inApp ?? true);
  const { count } = await db.notification.createMany({ data: inApp.map((userId) => ({ userId, ...note })), skipDuplicates: true });
  if (email) {
    const to = userIds.filter((id) => askedForEmail.includes(id) || prefs.get(id)?.email);
    if (email.template === "kickoff") await queueMail(to, "kickoff", message.dedupeKey, email.data, email.sendBefore);
    else await queueMail(to, "fulltime", message.dedupeKey, email.data, email.sendBefore);
  }
  return count;
}

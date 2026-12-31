import type { EntityType, NotificationType } from "@/generated/prisma/client";
import { db } from "../db";
import { logger } from "../logger";

export interface Announcement {
  type: NotificationType;
  /** Unique per thing announced, so a re-delivered event never notifies twice. */
  dedupeKey: string;
  title: string;
  body: string;
  href: string;
}

export type Target = { entityType: EntityType; entityId: number };

export interface DeliveryChannel {
  key: "email" | "push";
  deliver(userId: string, message: Announcement): Promise<void>;
}

/**
 * In-app delivery is built in. Email and push plug in here: implement DeliveryChannel, register
 * it, and users who switched that channel on for the type receive it.
 */
const channels: DeliveryChannel[] = [];
export const registerChannel = (channel: DeliveryChannel) => channels.push(channel);
export const activeChannels = () => channels.map((c) => c.key);

/** Notifies everyone watching any of the targets, once each, according to their preferences. */
export async function announce(message: Announcement, targets: Target[]): Promise<number> {
  if (targets.length === 0) return 0;
  const watchers = await db.watchlistItem.findMany({ where: { OR: targets }, select: { watchlist: { select: { userId: true } } } });
  return deliver(message, [...new Set(watchers.map((w) => w.watchlist.userId))]);
}

export async function deliver(message: Announcement, userIds: string[]): Promise<number> {
  if (userIds.length === 0) return 0;
  const prefs = new Map((await db.notificationPreference.findMany({ where: { userId: { in: userIds }, type: message.type } })).map((p) => [p.userId, p]));
  const inApp = userIds.filter((id) => prefs.get(id)?.inApp ?? true);
  const { count } = await db.notification.createMany({ data: inApp.map((userId) => ({ userId, ...message })), skipDuplicates: true });
  for (const channel of channels) {
    for (const id of userIds.filter((u) => prefs.get(u)?.[channel.key])) {
      await channel.deliver(id, message).catch((err: unknown) => logger.warn({ err, channel: channel.key }, "delivery failed"));
    }
  }
  return count;
}

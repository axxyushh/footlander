import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { db } from "../db";

const secret = () => createHash("sha256").update(`unsubscribe:${env().CLERK_SECRET_KEY ?? env().AUTH_DEV_SECRET ?? env().DATABASE_URL}`).digest();
const sign = (userId: string) => createHmac("sha256", secret()).update(userId).digest("base64url");

/** Works without signing in, as an unsubscribe link must. All it can do is turn emails off. */
export const unsubscribeToken = (userId: string) => `${userId}.${sign(userId)}`;

export function readUnsubscribeToken(token: string | undefined): string | null {
  const at = token?.lastIndexOf(".") ?? -1;
  if (!token || at < 1) return null;
  const userId = token.slice(0, at);
  const given = Buffer.from(token.slice(at + 1));
  const expected = Buffer.from(sign(userId));
  return given.length === expected.length && timingSafeEqual(given, expected) ? userId : null;
}

export async function stopMatchEmails(userId: string): Promise<void> {
  await db.$transaction([
    db.watchlistItem.updateMany({ where: { watchlist: { userId } }, data: { emailUpdates: false } }),
    db.notificationPreference.updateMany({ where: { userId }, data: { email: false } }),
    db.emailMessage.updateMany({ where: { userId, status: "PENDING", template: { not: "welcome" } }, data: { status: "SKIPPED", error: "unsubscribed" } }),
  ]);
}

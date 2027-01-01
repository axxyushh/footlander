import { cache } from "react";
import { cookies } from "next/headers";
import { authMode } from "@/lib/env";
import { db, type User } from "../db";
import { logger } from "../logger";
import { queueMail } from "../mail/outbox";
import { clerkPhoto } from "./photo";
import { DEV_COOKIE, readDevSession } from "./dev-session";

export function toHandle(value: string): string {
  const base = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
  return base.length >= 3 ? base : `fan_${base}`;
}

export async function ensureUser(authId: string, name: string, photoUrl: string | null = null): Promise<User> {
  const existing = await db.user.findUnique({ where: { authId } });
  if (existing) return existing;
  const base = toHandle(name);
  for (let attempt = 0; attempt < 6; attempt++) {
    const handle = attempt === 0 ? base : `${base}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      const user = await db.user.create({
        data: { authId, handle, displayName: name.slice(0, 40), photoUrl, watchlists: { create: { name: "My watchlist" } } },
      });
      // A welcome email that cannot be queued must not stop anyone signing in.
      await queueMail([user.id], "welcome", "welcome", { name: user.displayName }).catch((err: unknown) => logger.warn({ err }, "welcome email not queued"));
      return user;
    } catch (err) {
      // Lost a race on authId (another request created the row) or the handle is taken.
      const raced = await db.user.findUnique({ where: { authId } });
      if (raced) return raced;
      if ((err as { code?: string }).code !== "P2002") throw err;
    }
  }
  throw new Error("Could not allocate a handle.");
}

/** The signed-in user, resolved on the server. Client-supplied IDs are never trusted. */
export const getViewer = cache(async (): Promise<User | null> => {
  const mode = authMode();
  if (mode === "off") return null;
  if (mode === "dev") {
    const handle = readDevSession((await cookies()).get(DEV_COOKIE)?.value);
    return handle ? ensureUser(`dev:${handle}`, handle) : null;
  }
  const { auth, currentUser } = await import("@clerk/nextjs/server");
  const { userId } = await auth();
  if (!userId) return null;
  const existing = await db.user.findUnique({ where: { authId: userId } });
  if (existing) return existing;
  const profile = await currentUser();
  return ensureUser(userId, profile?.username || profile?.fullName || profile?.firstName || "Footlander fan", clerkPhoto(profile));
});

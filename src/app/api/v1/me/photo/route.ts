import { authMode } from "@/lib/env";
import { notFound } from "@/server/api/errors";
import { route } from "@/server/api/route";
import { clerkPhoto } from "@/server/auth/photo";
import { db } from "@/server/db";

/** Copies the current picture from Clerk. It is read from Clerk here, so a page cannot name any other image. */
export const PUT = route({ auth: "user" }, async ({ viewer }) => {
  if (authMode() !== "clerk") throw notFound("Page");
  const { currentUser } = await import("@clerk/nextjs/server");
  const photoUrl = clerkPhoto(await currentUser());
  const changed = photoUrl !== viewer.photoUrl;
  if (changed) await db.user.update({ where: { id: viewer.id }, data: { photoUrl } });
  return { data: { photoUrl, changed } };
});

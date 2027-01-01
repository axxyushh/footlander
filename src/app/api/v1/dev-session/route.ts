import { cookies } from "next/headers";
import { z } from "zod";
import { authMode } from "@/lib/env";
import { notFound } from "@/server/api/errors";
import { route } from "@/server/api/route";
import { createDevSession, DEV_COOKIE } from "@/server/auth/dev-session";
import { toHandle } from "@/server/auth/viewer";

/** Local sign-in used only while Clerk is not configured. It does not exist in production. */
const guard = () => {
  if (authMode() !== "dev") throw notFound("Page");
};

export const POST = route({ open: true, body: z.object({ name: z.string().trim().min(2, "Use at least two characters.").max(30) }) }, async ({ body }) => {
  guard();
  const handle = toHandle(body.name);
  (await cookies()).set(DEV_COOKIE, createDevSession(handle), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600 });
  return { data: { handle } };
});

export const DELETE = route({ open: true }, async () => {
  guard();
  (await cookies()).delete(DEV_COOKIE);
  return { data: { signedOut: true } };
});

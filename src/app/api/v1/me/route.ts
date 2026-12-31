import { z } from "zod";
import { conflict } from "@/server/api/errors";
import { route } from "@/server/api/route";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

const view = (u: { id: string; handle: string; displayName: string; bio: string | null; role: string }) => ({ id: u.id, handle: u.handle, displayName: u.displayName, bio: u.bio, role: u.role });

export const GET = route({ auth: "user" }, async ({ viewer }) => ({ data: view(viewer) }));

const body = z.object({
  displayName: z.string().trim().min(2, "Use at least two characters.").max(40),
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/, "Use 3 to 20 letters, numbers or underscores."),
  bio: z.string().trim().max(200).nullable().transform((v) => v || null),
});

export const PATCH = route({ auth: "user", body }, async ({ viewer, body }) => {
  const taken = await db.user.findUnique({ where: { handle: body.handle } });
  if (taken && taken.id !== viewer.id) throw conflict("That handle is taken.");
  return { data: view(await db.user.update({ where: { id: viewer.id }, data: body })) };
});

/** Deletes the Footlander account and everything it owns. The Clerk login is removed separately. */
export const DELETE = route({ auth: "user", body: z.object({ confirm: z.literal("DELETE") }) }, async ({ viewer }) => {
  await audit(null, "user.deleted", viewer.id);
  await db.user.delete({ where: { id: viewer.id } });
  return { data: { deleted: true } };
});

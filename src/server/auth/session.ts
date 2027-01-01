import { cookies } from "next/headers";
import { authMode } from "@/lib/env";
import { DEV_COOKIE, readDevSession } from "./dev-session";

/** Whether this visitor is signed in, without reading the database. Use getViewer for who they are. */
export async function hasSession(): Promise<boolean> {
  const mode = authMode();
  if (mode === "off") return false;
  if (mode === "dev") return readDevSession((await cookies()).get(DEV_COOKIE)?.value) !== null;
  const { auth } = await import("@clerk/nextjs/server");
  return (await auth()).userId !== null;
}

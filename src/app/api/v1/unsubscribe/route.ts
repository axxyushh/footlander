import { readUnsubscribeToken, stopMatchEmails } from "@/server/mail/unsubscribe";

/**
 * One-click unsubscribe (RFC 8058). Mail services call this from their own servers, so there is no
 * session and no origin: the signed token is the permission, and it can only turn emails off.
 */
export async function POST(request: Request) {
  const userId = readUnsubscribeToken(new URL(request.url).searchParams.get("token") ?? undefined);
  if (!userId) return Response.json({ error: { code: "bad_request", message: "This link is not valid." } }, { status: 400 });
  await stopMatchEmails(userId);
  return Response.json({ data: { unsubscribed: true } });
}

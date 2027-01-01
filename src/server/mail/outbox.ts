import { readFile } from "node:fs/promises";
import path from "node:path";
import { createTransport, type Transporter } from "nodemailer";
import type { EmailMessage, Prisma, User } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { SITE } from "@/lib/site";
import { db } from "../db";
import { fetchWithRetry } from "../fetch";
import { logger } from "../logger";
import { LOGO_CID, renderMail, type MailTemplates, type TemplateName } from "./templates";
import { unsubscribeToken } from "./unsubscribe";

export const mailConfigured = () => Boolean(env().SMTP_URL && env().EMAIL_FROM);

const MAX_ATTEMPTS = 5;
const BATCH = 20;

/** Stores an email to send. Calling it twice for the same event does nothing the second time. */
export async function queueMail<K extends TemplateName>(userIds: string[], template: K, dedupeKey: string, data: MailTemplates[K], sendBefore?: Date): Promise<number> {
  if (!mailConfigured() || userIds.length === 0) return 0;
  const { count } = await db.emailMessage.createMany({ data: userIds.map((userId) => ({ userId, template, dedupeKey, data: data as unknown as Prisma.InputJsonValue, sendBefore })), skipDuplicates: true });
  return count;
}

/** The address is read from Clerk when sending and never stored here. Only a verified one is used. */
export async function verifiedAddress(user: Pick<User, "authId">, fetcher: typeof fetchWithRetry = fetchWithRetry): Promise<string | null> {
  const key = env().CLERK_SECRET_KEY;
  if (!key || user.authId.startsWith("dev:")) return null;
  const res = await fetcher(`https://api.clerk.com/v1/users/${encodeURIComponent(user.authId)}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }, 2);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Clerk answered ${res.status} when asked for an address`);
  const body = (await res.json()) as { primary_email_address_id?: string | null; email_addresses?: { id: string; email_address: string; verification?: { status?: string } | null }[] };
  const verified = body.email_addresses?.filter((a) => a.verification?.status === "verified") ?? [];
  return (verified.find((a) => a.id === body.primary_email_address_id) ?? verified[0])?.email_address ?? null;
}

let transport: Transporter | null = null;
const mailer = () => (transport ??= createTransport(env().SMTP_URL!, { connectionTimeout: 15_000, socketTimeout: 30_000 } as never));
let logo: Buffer | null = null;
const logoFile = async () => (logo ??= await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", "brand", "email-logo.png")));

export type Send = (message: { to: string; from: string; subject: string; html: string; text: string; unsubscribeUrl: string }) => Promise<void>;

const smtp: Send = async ({ unsubscribeUrl, ...message }) => {
  await mailer().sendMail({
    ...message,
    attachments: [{ filename: "footlander.png", content: await logoFile(), cid: LOGO_CID, contentDisposition: "inline" }],
    headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
};

/** Sends what is waiting. Several workers can run this at once: each message is claimed by one. */
export async function sendPending(send: Send = smtp, address: (u: User) => Promise<string | null> = verifiedAddress): Promise<{ sent: number; failed: number }> {
  if (!mailConfigured()) return { sent: 0, failed: 0 };
  // A worker that stopped halfway leaves a claimed message behind.
  await db.emailMessage.updateMany({ where: { status: "SENDING", nextTryAt: { lt: new Date(Date.now() - 10 * 60_000) } }, data: { status: "PENDING" } });
  await db.emailMessage.updateMany({ where: { status: "PENDING", sendBefore: { lt: new Date() } }, data: { status: "SKIPPED", error: "too late to be useful" } });
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE "EmailMessage" SET status = 'SENDING', attempts = attempts + 1, "nextTryAt" = now()
    WHERE id IN (SELECT id FROM "EmailMessage" WHERE status = 'PENDING' AND "nextTryAt" <= now() ORDER BY "createdAt" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED) RETURNING id`;
  const messages = await db.emailMessage.findMany({ where: { id: { in: claimed.map((c) => c.id) } }, include: { user: true }, orderBy: { createdAt: "asc" } });
  let sent = 0;
  let failed = 0;
  for (const m of messages) {
    try {
      const to = await address(m.user);
      if (!to) {
        await db.emailMessage.update({ where: { id: m.id }, data: { status: "SKIPPED", error: "no verified address" } });
        continue;
      }
      await send({ to, ...compose(m) });
      await db.emailMessage.update({ where: { id: m.id }, data: { status: "SENT", sentAt: new Date(), error: null } });
      sent++;
    } catch (err) {
      failed++;
      const error = (err as Error).message.slice(0, 500);
      logger.warn({ error, id: m.id, attempt: m.attempts }, "email not sent");
      await db.emailMessage.update({ where: { id: m.id }, data: m.attempts >= MAX_ATTEMPTS ? { status: "FAILED", error } : { status: "PENDING", error, nextTryAt: new Date(Date.now() + 30_000 * 2 ** m.attempts) } });
    }
  }
  return { sent, failed };
}

function compose(m: EmailMessage & { user: User }) {
  const siteUrl = env().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const token = encodeURIComponent(unsubscribeToken(m.userId));
  const mail = renderMail(m.template as TemplateName, m.data as never, { siteUrl, unsubscribeUrl: m.template === "welcome" ? null : `${siteUrl}/unsubscribe?token=${token}`, timeZone: m.user.timeZone });
  const from = env().EMAIL_FROM!;
  return { ...mail, from: from.includes("<") ? from : `${SITE.name} <${from}>`, unsubscribeUrl: `${siteUrl}/api/v1/unsubscribe?token=${token}` };
}

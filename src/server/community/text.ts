import { fold } from "@/lib/text";

/** Invisible and direction-changing characters, used to disguise words or break layouts. */
const HIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/** Plain text only. React escapes it on output, so no markup ever reaches the page. */
export function cleanText(value: string): string {
  return value.normalize("NFC").replace(/\r\n?/g, "\n").replace(HIDDEN, "").replace(/\n{3,}/g, "\n\n").replace(/([\u0300-\u036f]{3})[\u0300-\u036f]+/g, "$1").trim();
}

const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;

/** Why a post looks like spam, or null. `recent` is the author's latest posts, newest first. */
export function spamReason(text: string, recent: { body: string; createdAt: Date }[], now = Date.now()): string | null {
  if ((text.match(LINK) ?? []).length > 2) return "Use at most two links.";
  const key = fold(text);
  if (recent.some((r) => now - r.createdAt.getTime() < 24 * 3600_000 && key.length > 12 && fold(r.body) === key)) return "You already posted this today.";
  if (/(.)\1{14,}/u.test(text)) return "That has too many repeated characters.";
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (letters.length > 40 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return "Turn caps lock off and try again.";
  return null;
}

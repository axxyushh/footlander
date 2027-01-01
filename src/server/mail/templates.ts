import { SITE } from "@/lib/site";

/** What an email needs, as stored in the outbox. Kept small so a template change applies to queued mail too. */
export interface MatchMailData {
  competition: string;
  round?: string | null;
  home: { name: string; short: string; colour?: string | null };
  away: { name: string; short: string; colour?: string | null };
  venue?: string | null;
  kickoffAt: string;
  href: string;
  /** False when nobody has confirmed the start: the email then says the match was due to begin. */
  confirmed?: boolean;
  note?: string | null;
}
export interface FullTimeMailData extends MatchMailData {
  homeGoals: number;
  awayGoals: number;
  homePens?: number | null;
  awayPens?: number | null;
  /** In match order. Empty when the source gives only the score. */
  scorers: { side: "home" | "away"; name: string; minute: string; kind?: string | null }[];
}
export interface WelcomeMailData {
  name: string;
}
export type MailTemplates = { kickoff: MatchMailData; fulltime: FullTimeMailData; welcome: WelcomeMailData };
export type TemplateName = keyof MailTemplates;

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

const C = { canvas: "#101312", surface: "#171b19", line: "#2d3531", text: "#f1f4ef", soft: "#c3ccc6", muted: "#98a59e", pitch: "#2f9e5c", ink: "#0e2419", lime: "#c8f031", limeInk: "#1a2200" };
const FONT = "'Jost','Futura','Century Gothic','Trebuchet MS',Arial,sans-serif";
const BODY = "'Figtree','Avenir Next','Segoe UI',Arial,sans-serif";
/** The logo travels inside the email, so it shows even when the site is running on a private address. */
export const LOGO_CID = "footlander-logo";

export const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const colour = (c: string | null | undefined, fallback: string) => (c && /^[0-9a-f]{6}$/i.test(c) ? `#${c}` : fallback);

function time(iso: string, timeZone: string | null): string {
  const options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" };
  try {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: timeZone ?? "UTC" }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(iso));
  }
}

interface Frame { preheader: string; body: string; action: { text: string; url: string }; siteUrl: string; unsubscribeUrl: string | null; logo: string }

function frame({ preheader, body, action, siteUrl, unsubscribeUrl, logo }: Frame): string {
  const e = escapeHtml;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${SITE.name}</title></head>
<body style="margin:0;padding:0;background:${C.canvas};color:${C.text};font-family:${BODY}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.canvas}" style="background:${C.canvas}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 18px"><a href="${e(siteUrl)}" style="text-decoration:none;color:${C.text}"><img src="${logo}" width="36" height="36" alt="" style="vertical-align:middle;border:0"><span style="font-family:${FONT};font-size:23px;font-weight:600;letter-spacing:-.3px;vertical-align:middle;padding-left:10px">${SITE.name}</span></a></td></tr>
<tr><td bgcolor="${C.surface}" style="background:${C.surface};border:1px solid ${C.line};border-radius:8px;overflow:hidden">${body}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:4px 24px 30px"><a href="${e(action.url)}" style="display:inline-block;background:${C.lime};color:${C.limeInk};font-family:${BODY};font-size:16px;font-weight:700;text-decoration:none;padding:13px 26px;border-radius:5px">${e(action.text)}</a></td></tr></table></td></tr>
<tr><td style="padding:20px 8px;color:${C.muted};font-size:13px;line-height:1.6">${SITE.tagline}<br>${unsubscribeUrl ? `You asked for emails about this match. <a href="${e(unsubscribeUrl)}" style="color:${C.soft}">Stop all match emails</a>.` : `You got this because you created a ${SITE.name} account.`}</td></tr>
</table></td></tr></table></body></html>`;
}

const team = (t: MatchMailData["home"], fallback: string) =>
  `<td width="38%" align="center" valign="top" style="padding:0 6px"><div style="width:52px;height:6px;border-radius:3px;background:${colour(t.colour, fallback)};margin:0 auto 12px"></div><div style="font-family:${FONT};font-size:20px;line-height:1.25;font-weight:600;color:${C.text}">${escapeHtml(t.name)}</div></td>`;

function scoreboard(d: MatchMailData, heading: string, centre: string, detail: string): string {
  const where = [d.competition, d.round].filter(Boolean).join(", ");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.ink}" style="background:${C.ink};border-bottom:3px solid ${C.pitch}"><tr><td align="center" style="padding:26px 16px 8px"><div style="font-family:${FONT};font-size:30px;font-weight:700;color:${C.lime}">${escapeHtml(heading)}</div><div style="font-size:14px;color:${C.soft};padding-top:4px">${escapeHtml(where)}</div></td></tr>
<tr><td style="padding:20px 10px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${team(d.home, C.pitch)}<td width="24%" align="center" valign="middle" style="font-family:${FONT};font-size:42px;line-height:1;font-weight:700;color:${C.text};white-space:nowrap">${centre}</td>${team(d.away, C.soft)}</tr></table></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:22px 24px 20px;font-size:16px;line-height:1.55;color:${C.soft}">${detail}</td></tr></table>`;
}

interface Context { siteUrl: string; unsubscribeUrl: string | null; timeZone: string | null; logo: string }

const render: { [K in TemplateName]: (d: MailTemplates[K], c: Context) => RenderedMail } = {
  kickoff(d, c) {
    const url = c.siteUrl + d.href;
    const confirmed = d.confirmed ?? true;
    const line = confirmed ? `${d.home.name} v ${d.away.name} has kicked off.` : `${d.home.name} v ${d.away.name} was due to kick off now.`;
    const extra = [`Kick-off: ${time(d.kickoffAt, c.timeZone)}`, d.venue ? `Venue: ${d.venue}` : null, d.note ?? null].filter((x): x is string => Boolean(x));
    return {
      subject: `${d.note ? `${d.note}: ` : ""}${confirmed ? "Kick-off" : "Kick-off time"}: ${d.home.short} v ${d.away.short}`,
      html: frame({ preheader: line, body: scoreboard(d, confirmed ? "We're under way" : "Kick-off time", "v", `<strong style="color:${C.text}">${escapeHtml(line)}</strong><br>${extra.map(escapeHtml).join("<br>")}`), action: { text: "Follow the match", url }, ...c }),
      text: [line, `${d.competition}${d.round ? `, ${d.round}` : ""}`, ...extra, "", `Follow the match: ${url}`].join("\n"),
    };
  },
  fulltime(d, c) {
    const url = c.siteUrl + d.href;
    const pens = d.homePens != null && d.awayPens != null;
    const winner = d.homeGoals === d.awayGoals ? (pens ? (d.homePens! > d.awayPens! ? d.home : d.away) : null) : d.homeGoals > d.awayGoals ? d.home : d.away;
    const line = winner ? `${winner.name} win${pens ? " on penalties" : ""}.` : "Honours even.";
    const score = `${d.home.short} ${d.homeGoals}–${d.awayGoals} ${d.away.short}${pens ? ` (${d.homePens}–${d.awayPens} on penalties)` : ""}`;
    const list = (side: "home" | "away") => d.scorers.filter((s) => s.side === side).map((s) => `${s.name} ${s.minute}${s.kind ? ` (${s.kind})` : ""}`);
    const column = (side: "home" | "away", align: string) => `<td width="50%" valign="top" align="${align}" style="font-size:15px;line-height:1.7;color:${C.soft};padding:0 6px">${list(side).map(escapeHtml).join("<br>")}</td>`;
    const scorers = d.scorers.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;border-top:1px solid ${C.line}"><tr><td colspan="2" style="height:12px;line-height:12px">&nbsp;</td></tr><tr>${column("home", "left")}${column("away", "right")}</tr></table>` : "";
    return {
      subject: `${d.note ? `${d.note}: ` : ""}Full-time: ${score}`,
      html: frame({ preheader: score, body: scoreboard(d, "Full-time", `${d.homeGoals}–${d.awayGoals}`, `<strong style="color:${C.text}">${escapeHtml(line)}</strong>${pens ? `<br>Penalties: ${d.homePens}–${d.awayPens}` : ""}${d.note ? `<br>${escapeHtml(d.note)}` : ""}${scorers}`), action: { text: "See the match report", url }, ...c }),
      text: [`Full-time: ${score}`, `${d.competition}${d.round ? `, ${d.round}` : ""}`, line, ...d.scorers.map((s) => `  ${s.minute} ${s.name}${s.kind ? ` (${s.kind})` : ""}, ${s.side === "home" ? d.home.short : d.away.short}`), "", `Match report: ${url}`].join("\n"),
    };
  },
  welcome(d, c) {
    const url = `${c.siteUrl}/players`;
    const rows = [["Watch", "Follow players, clubs and matches, and get an email at kick-off and full time."], ["Play", "Pick 15 players for the free fantasy league."], ["Talk", "Predict scores and join the conversation."]];
    return {
      subject: `Welcome to ${SITE.name}, ${d.name}`,
      html: frame({
        preheader: "Your account is ready.",
        body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.ink}" style="background:${C.ink};border-bottom:3px solid ${C.pitch}"><tr><td style="padding:34px 26px"><div style="font-family:${FONT};font-size:34px;line-height:1.1;font-weight:700;color:${C.text}">You're in the squad, ${escapeHtml(d.name)}.</div><div style="font-size:16px;color:${C.soft};padding-top:10px">Your account is ready.</div></td></tr></table><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:16px 26px 12px">${rows.map(([k, v]) => `<tr><td width="72" valign="top" style="font-family:${FONT};font-size:18px;font-weight:600;color:${C.lime};padding:9px 0">${k}</td><td style="font-size:16px;line-height:1.5;color:${C.soft};padding:9px 0">${v}</td></tr>`).join("")}</table>`,
        action: { text: "Find your first player", url }, ...c,
      }),
      text: [`You're in the squad, ${d.name}. Your ${SITE.name} account is ready.`, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", url].join("\n"),
    };
  },
};

export function renderMail<K extends TemplateName>(template: K, data: MailTemplates[K], context: Partial<Context> & { siteUrl: string }): RenderedMail {
  // Team and player names come from outside sources: a line break in a subject could add headers.
  const mail = render[template](data, { unsubscribeUrl: null, timeZone: null, logo: `cid:${LOGO_CID}`, ...context });
  return { ...mail, subject: mail.subject.replace(/[\r\n]+/g, " ") };
}

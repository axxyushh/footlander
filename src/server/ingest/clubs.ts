import { SITE } from "@/lib/site";
import type { Prisma } from "@/generated/prisma/client";
import { bumpDataVersion } from "../cache";
import { db } from "../db";
import { logger } from "../logger";
import { fetchWithRetry } from "./files";
import { TROPHIES, winnerPages, winnersFrom, type Winner } from "./honours";
import { attr, findAll, parseHtml, text, type Node } from "./html";
import { compareTeamNames } from "./identity";
import { IngestStore } from "./store";

/**
 * Club histories, details and titles from English Wikipedia, through its public API.
 *
 * A club is matched to an article by name, and by founding year or country as well. One that does not
 * clear that is left out. Titles come from each trophy's own list of winners, and a club's row is used
 * only when its winning years add up to the number of wins beside them.
 */
const API = "https://en.wikipedia.org/w/api.php";
const USER_AGENT = `Footlander/0.1 (${SITE.developer.github})`;
const FRESH_DAYS = 25;
const HISTORY_CHARS = 4_000;

type Fetcher = typeof fetchWithRetry;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── Finding the article ──

export interface Candidate { title: string; index: number; description?: string; redirects?: { title: string }[] }
export interface Club { id: number; name: string; shortName: string; country: string | null; foundedYear: number | null }

const IRREGULAR: Record<string, string> = {
  spain: "spanish", france: "french|monaco", netherlands: "dutch", wales: "welsh", switzerland: "swiss", denmark: "danish", türkiye: "turk", greece: "greek", ireland: "irish", "republic of ireland": "ireland|irish",
  "northern ireland": "northern ir", scotland: "scottish", england: "english", finland: "finnish", sweden: "swedish", poland: "polish", cyprus: "cypriot", czechia: "czech", "bosnia-herzegovina": "bosnia", "bosnia and herzegovina": "bosnia", iceland: "icelandic", "san marino": "sammarinese", "north macedonia": "macedonia", "faroe islands": "faroe",
};
/** Country names as Wikipedia writes them, for its search. */
const SEARCH_NAME: Record<string, string> = { Czechia: "Czech Republic", "Bosnia-Herzegovina": "Bosnia and Herzegovina", Türkiye: "Turkey" };
/** Whether an article's short description, such as "Association football club in Nice, France", names the country. */
export function inCountry(description: string, country: string): boolean {
  const c = country.toLowerCase();
  const words = [c, ...(IRREGULAR[c]?.split("|") ?? [c.slice(0, Math.max(4, c.length - 3))])];
  return words.some((w) => description.toLowerCase().includes(w));
}

/** A men's first team, not its season, stadium, players, women's or reserve side. */
export const isClubArticle = (c: Candidate) =>
  /\b(club|team)\b/i.test(c.description ?? "") && !/\b(women|ladies|reserve|youth|under|futsal|basketball|handball|season|national|supporter|defunct stadium|museum)/i.test(c.description ?? "") &&
  !/\((women|ladies|futsal|basketball|handball|sports club)|W\.F\.C|\b(Women|Ladies|Futsal)\b|\bFem|\bseasons?\b|^List of|^History of|Academy|Reserves|\b(II|III|B)$/i.test(c.title);

export interface Match { title: string; how: "exact" | "core" | "contained"; /** Without an agreeing founding year, this is not enough on its own. */ needsYear: boolean }

/** Articles that could be this club, likeliest first. */
export function rankArticles(club: Club, found: Candidate[]): Match[] {
  const order = ["exact", "core", "contained"] as const;
  return found
    .filter(isClubArticle)
    .flatMap((c) => {
      const names = [c.title.replace(/ \([^)]*\)$/, ""), ...(c.redirects ?? []).map((r) => r.title)];
      const how = order.find((h) => names.some((n) => compareTeamNames(club.name, n) === h));
      return how ? [{ c, how, here: !!club.country && inCountry(c.description ?? "", club.country) }] : [];
    })
    // "Galatasaray S.K. (football)" is the team, "Galatasaray S.K." the whole sports club.
    .sort((a, b) => Number(b.here) - Number(a.here) || Number(/\(football/.test(b.c.title)) - Number(/\(football/.test(a.c.title)) || order.indexOf(a.how) - order.indexOf(b.how) || a.c.index - b.c.index)
    .map(({ c, how, here }) => ({ title: c.title, how, needsYear: how === "contained" || (!here && !(c.index === 1 && club.foundedYear === null)) }));
}

/**
 * The founding year settles which of several same-named clubs is meant: FC Lyon (1893) is not
 * Olympique Lyonnais (1950). When no year agrees, only a clear name in the right country will do.
 */
export function settle(ranked: (Match & { year: number })[], foundedYear: number | null): (Match & { year: number }) | null {
  return ranked.find((m) => foundedYear && m.year && Math.abs(m.year - foundedYear) <= 1) ?? ranked.find((m) => !m.needsYear) ?? null;
}

// ── Reading the article ──

const FIELDS: [keyof Details, RegExp][] = [
  ["fullName", /^full name/i], ["nickname", /^nicknames?/i], ["founded", /^founded/i], ["dissolved", /^dissolved/i], ["ground", /^(ground|stadium)/i], ["capacity", /^capacity/i],
  ["owner", /^owners?/i], ["president", /^(co-)?(president|chair)/i], ["coach", /^(manager|head coach|coach)/i], ["website", /^website/i],
];
export interface Details { fullName?: string; nickname?: string; founded?: string; dissolved?: string; ground?: string; capacity?: string; owner?: string; president?: string; coach?: string; website?: string }

export function detailsFrom(html: string): Details {
  const box = findAll(parseHtml(html), (n) => n.tag === "table" && /\binfobox\b/.test(attr(n, "class") ?? ""))[0];
  const out: Details = {};
  if (!box) return out;
  for (const row of findAll(box, (n) => n.tag === "tr")) {
    const cells = row.kids.filter((k): k is Node => typeof k !== "string" && (k.tag === "th" || k.tag === "td"));
    if (cells.length !== 2 || cells[0]!.tag !== "th") continue;
    const key = FIELDS.find(([, re]) => re.test(text(cells[0]!)))?.[0];
    if (!key || out[key]) continue;
    if (key === "website") {
      const href = findAll(cells[1]!, (n) => n.tag === "a").map((a) => attr(a, "href") ?? "").map((h) => (h.startsWith("//") ? `https:${h}` : h)).find((h) => /^https?:\/\//.test(h));
      if (href) out.website = href.slice(0, 200);
      continue;
    }
    let value = text(cells[1]!).replace(/\[[^\]]*\]/g, "").split("\n").map((v) => v.trim()).filter(Boolean).join(key === "founded" || key === "dissolved" ? " " : ", ").replace(/,\s*(?=[,(])/g, " ").replace(/\s+/g, " ");
    if (key === "founded" || key === "dissolved") value = value.replace(/\s*;?\s*\(?\d+ years? ago\)?\s*(\([\d-]+\))?/g, " ").replace(/\s*\(\d{4}(-\d\d)*\)/g, "");
    if (key === "capacity") value = /\d[\d,. ]*\d/.exec(value)?.[0] ?? "";
    value = tidy(value.replace(/\s+/g, " "));
    if (value && value.length <= 240) out[key] = value;
  }
  return out;
}

const tidy = (s: string) => s.replace(/\(\s*[;,]?\s*\)/g, "").replace(/\(\s*[;,]\s*/g, "(").replace(/\(\s+/g, "(").replace(/[^\S\n]{2,}/g, " ").replace(/ ([,.;)])/g, "$1").trim();

/** Splits an article's plain text into its opening and its History section. */
export function storyFrom(extract: string): { about: string | null; history: string | null } {
  const parts = extract.split(/\n==(?!=)\s*(.+?)\s*==(?!=)\n?/);
  const paragraphs = (s: string) => s.split("\n").map(tidy).filter((p) => p.length > 1);
  const about = paragraphs(parts[0] ?? "").join("\n\n");
  let at = -1;
  for (let i = 1; i < parts.length; i += 2) if (/^(club )?history\b/i.test(parts[i]!)) { at = i; break; }
  const kept: string[] = [];
  let size = 0;
  for (const line of at < 0 ? [] : paragraphs(parts[at + 1] ?? "")) {
    const heading = /^={3,}\s*(.+?)\s*={3,}$/.exec(line);
    const next = heading ? `## ${heading[1]}` : line;
    if (size + next.length > HISTORY_CHARS && size) break;
    // A heading directly followed by another has nothing under it in plain text.
    if (heading && kept.at(-1)?.startsWith("## ")) size -= kept.pop()!.length;
    kept.push(next);
    size += next.length;
  }
  while (kept.at(-1)?.startsWith("## ")) kept.pop();
  return { about: about || null, history: kept.join("\n\n") || null };
}

// ── The import ──

interface QueryPage { title: string; missing?: boolean; index?: number; description?: string; extract?: string; redirects?: { title: string }[] }
interface Answer { error?: { info: string }; parse?: { title: string; text: string }; query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: QueryPage[] } }

export async function ingestClubs(refresh = false, fetcher: Fetcher = fetchWithRetry, gapMs = 150): Promise<{ clubs: number; matched: number; titles: number; lists: number }> {
  await IngestStore.registerProviders();
  const store = new IngestStore("wikipedia");
  const ask = async (params: Record<string, string>): Promise<Answer> => {
    const res = await fetcher(`${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`, { headers: { "user-agent": USER_AGENT, "api-user-agent": USER_AGENT } });
    if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
    const json = (await res.json()) as Answer;
    await pause(gapMs);
    return json;
  };
  return store.run("clubs", async () => {
    const latest = await db.season.findFirst({ where: { competition: { slug: "premier-league" } }, orderBy: { startYear: "desc" }, select: { startYear: true } });
    const clubs = await db.team.findMany({
      where: { kind: "CLUB", gender: "MEN", isDemo: false, ...(refresh ? {} : { OR: [{ profile: null }, { profile: { fetchedAt: { lt: new Date(Date.now() - FRESH_DAYS * 86_400_000) } } }] }) },
      select: { id: true, name: true, shortName: true, country: true, foundedYear: true, seasons: { select: { season: { select: { startYear: true } } } } },
    });
    // This season's clubs first, so their pages fill within the first minutes.
    const playing = (c: (typeof clubs)[number]) => Number(c.seasons.some((s) => s.season.startYear === latest?.startYear));
    clubs.sort((a, b) => playing(b) - playing(a) || b.seasons.length - a.seasons.length);
    const taken = new Map((await db.clubProfile.findMany({ select: { teamId: true, pageTitle: true } })).map((p) => [p.pageTitle, p.teamId]));
    const left: string[] = [];
    let matched = 0;
    let failures = 0;
    for (const club of clubs) {
      try {
        const profile = await readClub(club, ask);
        failures = 0;
        if (typeof profile === "string") {
          left.push(`${club.name} (${club.country ?? "?"}): ${profile}`);
          continue;
        }
        const owner = taken.get(profile.pageTitle);
        if (owner !== undefined && owner !== club.id) {
          left.push(`${club.name}: ${profile.pageTitle} already belongs to another club`);
          continue;
        }
        taken.set(profile.pageTitle, club.id);
        const data = { ...profile, sourceKey: "wikipedia", fetchedAt: new Date() };
        await db.clubProfile.upsert({ where: { teamId: club.id }, create: { teamId: club.id, ...data }, update: data });
        await db.externalMapping.deleteMany({ where: { providerKey: "wikipedia", entityType: "TEAM", internalId: club.id } });
        await db.externalMapping.createMany({ data: [{ providerKey: "wikipedia", entityType: "TEAM", externalId: profile.pageTitle, internalId: club.id, method: "name and country or year" }], skipDuplicates: true });
        matched++;
        if (matched % 50 === 0) logger.info({ matched, of: clubs.length }, "club histories added");
      } catch (err) {
        if (++failures >= 3) throw err;
        left.push(`${club.name}: ${(err as Error).message}`);
      }
    }
    if (left.length) logger.warn({ clubs: left }, "clubs without an article");
    const { titles, lists } = await readTitles(ask);
    await bumpDataVersion();
    return { clubs: clubs.length, matched, titles, lists };
  });
}

/** Former names whose article is about another club: Atlético won two titles after its merger with Aviación Nacional. */
const FORMER: Record<string, string> = { "Atlético Aviación": "Atlético Madrid" };

type Ask = (params: Record<string, string>) => Promise<Answer>;
type Profile = Omit<Prisma.ClubProfileUncheckedCreateInput, "teamId" | "sourceKey" | "fetchedAt">;

/** The club's profile, or why there is none. */
async function readClub(club: Club, ask: Ask): Promise<Profile | string> {
  const found = (await ask({ action: "query", generator: "search", gsrsearch: `${club.name} football club ${SEARCH_NAME[club.country ?? ""] ?? club.country ?? ""}`.trim(), gsrlimit: "8", prop: "description" })).query?.pages ?? [];
  const list: Candidate[] = found.map((p) => ({ title: p.title, index: p.index ?? 99, description: p.description }));
  const read = new Map<string, { title: string; details: Details; year: number }>();
  const withYears = async (ranked: Match[]) => {
    const out: (Match & { year: number })[] = [];
    for (const m of ranked.slice(0, 4)) {
      if (!read.has(m.title)) {
        const { parse } = await ask({ action: "parse", page: m.title, section: "0", prop: "text", redirects: "1", disableeditsection: "1" });
        const details = parse ? detailsFrom(parse.text) : {};
        read.set(m.title, { title: parse?.title ?? m.title, details, year: Number(/\b(1[89]|20)\d\d\b/.exec(details.founded ?? "")?.[0] ?? 0) });
      }
      const year = read.get(m.title)!.year;
      out.push({ ...m, year });
      if (club.foundedYear && year && Math.abs(year - club.foundedYear) <= 1) break;
    }
    return out;
  };
  const agrees = (m: { year: number } | null) => !!m && !!club.foundedYear && Math.abs(m.year - club.foundedYear) <= 1;
  let match = settle(await withYears(rankArticles(club, list)), club.foundedYear);
  if (!agrees(match)) {
    // The article may use another name for the club. Its redirects list the others.
    const names = list.filter(isClubArticle).sort((a, b) => a.index - b.index).slice(0, 4).map((c) => c.title);
    if (names.length) {
      const more = (await ask({ action: "query", titles: names.join("|"), prop: "redirects", rdlimit: "500" })).query?.pages ?? [];
      const wider = settle(await withYears(rankArticles(club, list.map((c) => ({ ...c, redirects: more.find((m) => m.title === c.title)?.redirects })))), club.foundedYear);
      if (agrees(wider) || !match) match = wider;
    }
  }
  if (!match) return `no match among ${list.slice(0, 3).map((c) => c.title).join(", ") || "no results"}`;
  if (!agrees(match) && club.foundedYear && match.year) logger.info({ club: club.name, article: match.title, ours: club.foundedYear, theirs: match.year }, "founding years differ");
  const { title, details } = read.get(match.title)!;
  const extract = (await ask({ action: "query", prop: "extracts", explaintext: "1", titles: title })).query?.pages?.[0]?.extract ?? "";
  return { ...Object.fromEntries(FIELDS.map(([k]) => [k, details[k] ?? null])), pageTitle: title, pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, ...storyFrom(extract) };
}

async function readTitles(ask: Ask): Promise<{ titles: number; lists: number }> {
  const teams = new Map((await db.clubProfile.findMany({ select: { teamId: true, pageTitle: true } })).map((p) => [p.pageTitle, p.teamId]));
  let titles = 0;
  let lists = 0;
  /** The article each name leads to today. */
  const resolve = async (names: string[]) => {
    const out = new Map<string, string>();
    for (let i = 0; i < names.length; i += 50) {
      const part = names.slice(i, i + 50);
      const q = (await ask({ action: "query", titles: part.join("|"), redirects: "1" })).query;
      for (const n of part) {
        const normal = q?.normalized?.find((x) => x.from === n)?.to ?? n;
        out.set(n, FORMER[n] ?? q?.redirects?.find((x) => x.from === normal)?.to ?? normal);
      }
    }
    return out;
  };
  for (const trophy of TROPHIES) {
    const page = await ask({ action: "parse", page: trophy.page, prop: "text", redirects: "1", disableeditsection: "1" });
    let { winners, rejected } = page.parse ? winnersFrom(page.parse.text) : { winners: [] as Winner[], rejected: [page.error?.info ?? "no page"] };
    if (page.parse && rejected.length) {
      const now = await resolve(winnerPages(page.parse.text));
      ({ winners, rejected } = winnersFrom(page.parse.text, (p) => now.get(p) ?? p));
    }
    if (rejected.length) logger.warn({ trophy: trophy.title, rejected }, "winners left out because their years do not add up");
    // Keep what we have when a list changes shape and can no longer be read.
    if (!winners.length) continue;
    lists++;
    const real = await resolve([...new Set(winners.map((w) => w.page))]);
    const rows = winners.flatMap((w) => {
      const teamId = teams.get(real.get(w.page)!);
      return teamId === undefined ? [] : w.years.map((y) => ({ dedupeKey: `wikipedia:${teamId}:${trophy.title}:${y.label ?? y.year}`, kind: "TROPHY" as const, title: trophy.title, year: y.year, label: y.label, teamId, sourceKey: "wikipedia" }));
    });
    await db.$transaction([db.achievement.deleteMany({ where: { sourceKey: "wikipedia", title: trophy.title } }), db.achievement.createMany({ data: rows, skipDuplicates: true })]);
    titles += rows.length;
    logger.info({ trophy: trophy.title, winners: winners.length, titles: rows.length }, "titles added");
  }
  return { titles, lists };
}

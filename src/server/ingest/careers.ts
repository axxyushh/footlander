import { SITE } from "@/lib/site";
import type { Prisma } from "@/generated/prisma/client";
import { bumpDataVersion } from "../cache";
import { db } from "../db";
import { logger } from "../logger";
import { fetchWithRetry } from "./files";
import { compareTeamNames } from "./identity";
import { impossibleYears, separateNamesakes } from "./namesakes";
import { IngestStore } from "./store";
import { readCareer, type Career } from "./wikitext";

/**
 * Whole-career totals, present club and club history, from players' English Wikipedia articles.
 *
 * Season statistics cover only the competitions we hold, so their sum is not a career. An article is
 * used when its birth date is the player's. Without one on our side, the present club has to agree.
 */
const API = "https://en.wikipedia.org/w/api.php";
const USER_AGENT = `Footlander/0.1 (${SITE.developer.github})`;
const FRESH_DAYS = 25;
const PAGES = 20;

type Fetcher = typeof fetchWithRetry;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Subject { id: number; fullName: string; shortName: string; birthDate: string | null; wikipediaUrl: string | null; club: { name: string; page: string | null } | null; apps: number; goals: number; /** First and last season here. */ first: number; year: number }

/** Titles the article may have, likeliest first. */
export function titlesFor(p: Subject): string[] {
  const known = /\/wiki\/([^#?]+)/.exec(p.wikipediaUrl ?? "")?.[1];
  // Sources drop some accents and keep others. Wikipedia redirects from the spelling without any.
  const plain = p.fullName.normalize("NFD").replace(/\p{M}/gu, "");
  const names = [...new Set([p.fullName, ...(p.shortName.includes(".") ? [] : [p.shortName]), plain])];
  const year = p.birthDate?.slice(0, 4);
  return [...new Set([...(known ? [decodeURIComponent(known).replace(/_/g, " ")] : []), ...names, ...names.flatMap((n) => [`${n} (footballer)`, ...(year ? [`${n} (footballer, born ${year})`] : [])])])];
}

/** The footballers on a disambiguation page, to try one by one: "Rodri (footballer, born 1996)". */
export function listed(text: string): string[] {
  if (!/\{\{\s*(?:[^{}|]*disambig|hndis|given name|surname|human name)/i.test(text)) return [];
  const lines = text.split("\n").filter((l) => /^\*/.test(l) && /foot/i.test(l));
  return [...new Set(lines.flatMap((l) => /\[\[([^\]|#]+)/.exec(l)?.[1]?.trim() ?? []))].slice(0, 12);
}

export function isThem(p: Subject, c: Career): boolean {
  if (p.birthDate && c.birthDate === p.birthDate) return true;
  // A slip in one part of a date is common. It passes only when the present club agrees as well.
  if (p.birthDate && p.birthDate.split("-").filter((x, i) => x === c.birthDate?.split("-")[i]).length !== 2) return false;
  if (!c.birthDate || impossibleYears(c.birthDate, false, [p.first, p.year]).length) return false;
  return !!p.club && !!c.club && (p.club.page !== null && p.club.page === c.club.page || ["exact", "core"].includes(compareTeamNames(p.club.name, c.club.name) ?? ""));
}

/** Totals below what we can count ourselves are out of date, so they are left out. */
export function totals(p: Pick<Subject, "apps" | "goals">, c: Career) {
  if (!c.clubTotal) return { clubApps: null, clubGoals: null, apps: null, goals: null };
  const apps = c.clubTotal.apps + (c.national?.apps ?? 0);
  const goals = c.clubTotal.goals + (c.national?.goals ?? 0);
  return apps >= p.apps && goals >= p.goals ? { clubApps: c.clubTotal.apps, clubGoals: c.clubTotal.goals, apps, goals } : { clubApps: null, clubGoals: null, apps: null, goals: null };
}

/**
 * Our matches know a player's club only while it plays in a competition we hold. Someone who left for
 * another league stays at the old club for ever, so the article decides unless our match is newer.
 */
export async function applyPresentClubs(): Promise<number> {
  const unlinked = await db.$queryRaw<{ id: number; club: string; team: number; name: string }[]>`
    SELECT c."playerId" AS id, c.club, t.id AS team, t.name FROM "PlayerCareer" c JOIN "Player" p ON p.id = c."playerId" JOIN "Team" t ON t.id = p."currentTeamId"
    WHERE c.club IS NOT NULL AND c."clubTeamId" IS DISTINCT FROM t.id`;
  const same = unlinked.filter((u) => compareTeamNames(u.club, u.name));
  await db.$executeRaw`UPDATE "PlayerCareer" c SET "clubTeamId" = x.team FROM unnest(${same.map((u) => u.id)}::int[], ${same.map((u) => u.team)}::int[]) AS x(id, team) WHERE c."playerId" = x.id`;
  return db.$executeRaw`
    UPDATE "Player" p SET "currentTeamId" = c."clubTeamId", "currentTeamAsOf" = c."fetchedAt"::date, "shirtNumber" = NULL
    FROM "PlayerCareer" c WHERE c."playerId" = p.id AND p."currentTeamId" IS DISTINCT FROM c."clubTeamId"
      AND (p."currentTeamAsOf" IS NULL OR p."currentTeamAsOf" < c."fetchedAt" - interval '90 days' OR (c.club IS NOT NULL AND p."currentTeamAsOf" < coalesce(c."asOf", c."fetchedAt")))`;
}

interface Answer { continue?: Record<string, string>; query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: { title: string; revisions?: { slots: { main: { content?: string } } }[] }[] } }

export async function ingestCareers(refresh = false, fetcher: Fetcher = fetchWithRetry, gapMs = 250): Promise<{ moved: number; players: number; matched: number; totals: number }> {
  await IngestStore.registerProviders();
  const store = new IngestStore("wikipedia");
  return store.run("careers", async () => {
    await separateNamesakes();
    const stale = new Date(Date.now() - FRESH_DAYS * 86_400_000);
    const latest = (await db.playerSeasonStats.aggregate({ _max: { startYear: true } }))._max.startYear ?? 0;
    const rows = await db.$queryRaw<(Omit<Subject, "club"> & { club: string | null; clubPage: string | null })[]>`
      SELECT p.id, p."fullName", p."shortName", to_char(p."birthDate", 'YYYY-MM-DD') AS "birthDate", p."wikipediaUrl", t.name AS club, cp."pageTitle" AS "clubPage", s.apps, s.goals, s.first, s.year
      FROM "Player" p
      JOIN (SELECT "playerId", sum(appearances)::int AS apps, sum(goals)::int AS goals, min("startYear") AS first, max("startYear") AS year FROM "PlayerSeasonStats" GROUP BY 1) s ON s."playerId" = p.id
      LEFT JOIN "Team" t ON t.id = p."currentTeamId" LEFT JOIN "ClubProfile" cp ON cp."teamId" = t.id
      LEFT JOIN "PlayerCareer" c ON c."playerId" = p.id
      WHERE NOT p."isDemo" AND (p."birthDate" IS NOT NULL OR t.id IS NOT NULL) AND (s.year >= ${latest - 3} OR s.apps >= 100) AND (c."playerId" IS NULL OR c.apps IS NULL OR c."fetchedAt" < ${refresh ? new Date() : stale})
      ORDER BY s.goals DESC, s.apps DESC`;
    const players: Subject[] = rows.map((r) => ({ ...r, club: r.club ? { name: r.club, page: r.clubPage } : null }));
    const teams = new Map((await db.clubProfile.findMany({ select: { teamId: true, pageTitle: true } })).map((c) => [c.pageTitle, c.teamId]));
    const taken = new Map((await db.playerCareer.findMany({ select: { playerId: true, pageTitle: true } })).map((c) => [c.pageTitle, c.playerId]));

    const read = async (titles: string[]) => {
      const found = new Map<string, { title: string; text: string }>();
      const alias = new Map<string, string>();
      let more: Record<string, string> | undefined = {};
      while (more) {
        const body = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", prop: "revisions", rvprop: "content", rvslots: "main", titles: titles.join("|"), ...more });
        const res = await fetcher(API, { method: "POST", headers: { "user-agent": USER_AGENT, "api-user-agent": USER_AGENT, "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
        if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
        const json = (await res.json()) as Answer;
        for (const x of [...(json.query?.normalized ?? []), ...(json.query?.redirects ?? [])]) alias.set(x.from, x.to);
        for (const p of json.query?.pages ?? []) {
          const text = p.revisions?.[0]?.slots.main.content;
          if (text) found.set(p.title, { title: p.title, text });
        }
        more = json.continue;
        await pause(gapMs);
      }
      return (title: string) => {
        let t = title;
        for (let i = 0; i < 3 && alias.has(t); i++) t = alias.get(t)!;
        return found.get(t);
      };
    };

    let matched = 0;
    let complete = 0;
    let failures = 0;
    let left = players.map((p) => ({ p, titles: titlesFor(p), asked: [] as string[] }));
    // The likeliest title for everyone first, then the next one for those still without an article.
    for (let round = 0; left.length && round < 14; round++) {
      const next: typeof left = [];
      for (let i = 0; i < left.length; i += PAGES) {
        const batch = left.slice(i, i + PAGES);
        try {
          const page = await read(batch.map((b) => b.titles[0]!));
          failures = 0;
          const data: Prisma.PlayerCareerCreateManyInput[] = [];
          const dated: { id: number; birthDate: Date }[] = [];
          for (const b of batch) {
            const hit = page(b.titles[0]!);
            const career = hit ? readCareer(hit.text) : null;
            const owner = hit ? taken.get(hit.title) : undefined;
            if (!hit || !career || !isThem(b.p, career) || (owner !== undefined && owner !== b.p.id)) {
              const others = [...b.titles.slice(1), ...(hit ? listed(hit.text).filter((t) => !b.titles.includes(t) && !b.asked.includes(t)) : [])];
              if (others.length) next.push({ p: b.p, titles: others, asked: [...b.asked, b.titles[0]!] });
              continue;
            }
            taken.set(hit.title, b.p.id);
            if (b.p.birthDate !== career.birthDate) dated.push({ id: b.p.id, birthDate: new Date(career.birthDate!) });
            const sums = totals(b.p, career);
            if (sums.apps !== null) complete++;
            data.push({
              playerId: b.p.id, sourceKey: "wikipedia", pageTitle: hit.title, pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`,
              club: career.club?.name ?? null, clubTeamId: (career.club?.page && teams.get(career.club.page)) || null,
              ...sums, caps: career.national?.apps ?? null, capGoals: career.national?.goals ?? null,
              spells: career.spells as unknown as Prisma.InputJsonValue, asOf: career.asOf ? new Date(career.asOf) : null, fetchedAt: new Date(),
            });
          }
          for (const d of dated) await db.player.update({ where: { id: d.id }, data: { birthDate: d.birthDate } });
          await db.$transaction([db.playerCareer.deleteMany({ where: { playerId: { in: data.map((d) => d.playerId) } } }), db.playerCareer.createMany({ data })]);
          matched += data.length;
        } catch (err) {
          if (++failures >= 3) throw err;
          logger.warn({ err: (err as Error).message }, "player articles skipped, a later run will fill them");
        }
        if ((i / PAGES) % 25 === 24) {
          await bumpDataVersion();
          logger.info({ round: round + 1, done: i + PAGES, of: left.length, matched, totals: complete }, "player careers added");
        }
      }
      left = next;
    }
    const moved = await applyPresentClubs();
    await bumpDataVersion();
    return { moved, players: players.length, matched, totals: complete };
  });
}

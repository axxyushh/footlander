import type { Gender } from "@/generated/prisma/client";
import { SITE } from "@/lib/site";
import { db } from "../db";
import { logger } from "../logger";
import { fetchWithRetry } from "./files";
import { resolvePerson, type PersonRecord } from "./identity";
import { IngestStore } from "./store";

/**
 * Player photos from Wikimedia Commons. Wikidata says which photo shows which footballer; the person
 * is matched by exact birth date and name. Only photos under a free licence are used, each with its
 * author, licence and source page. Photos are linked, not copied. Players under 18 are left out.
 */
const USER_AGENT = `Footlander/0.1 (${SITE.developer.github})`;
const ADULT = 18;
/** One of Wikimedia's standard thumbnail sizes, which its servers keep ready. */
const WIDTH = 330;

interface Row { file: string; name: string; birthDate: string; gender: Gender }

const headers = { "user-agent": USER_AGENT, "api-user-agent": USER_AGENT };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Footballers (occupation Q937857) born in a range of years who have a photo. */
export function sparql(from: number, to: number): string {
  return `SELECT ?p ?dob ?img ?sex (SAMPLE(?l) AS ?name) WHERE {
  ?p wdt:P106 wd:Q937857 ; wdt:P18 ?img ; p:P569/psv:P569 [ wikibase:timeValue ?dob ; wikibase:timePrecision 11 ] .
  FILTER(?dob >= "${from}-01-01T00:00:00Z"^^xsd:dateTime && ?dob < "${to}-01-01T00:00:00Z"^^xsd:dateTime)
  OPTIONAL { ?p wdt:P21 ?sex }
  ?p rdfs:label ?l . FILTER(LANG(?l) IN ("en", "mul"))
} GROUP BY ?p ?dob ?img ?sex`;
}

export function parseRows(json: unknown): Row[] {
  const bindings = (json as { results: { bindings: Record<string, { value: string }>[] } }).results.bindings;
  return bindings.flatMap((b) => {
    const file = b.img?.value.split("/Special:FilePath/")[1];
    if (!file || !b.name || !b.dob) return [];
    // Q6581072 female, Q1052281 trans woman. Anything else plays in our men's data or fails the name match.
    const women = ["Q6581072", "Q1052281"].some((q) => b.sex?.value.endsWith(`/${q}`));
    return [{ file: decodeURIComponent(file).replace(/_/g, " "), name: b.name.value, birthDate: b.dob.value.slice(0, 10), gender: women ? "WOMEN" : "MEN" }];
  });
}

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

/** Free to show with credit. "Non-commercial", "no derivatives" and fair use are not. */
export const freeLicence = (name: string) => /^(cc0|cc[- ]by(?:[- ]sa)?[- ]\d|public domain|pd\b|attribution$|no restrictions)/i.test(name.trim()) && !/\b(nc|nd)\b/i.test(name);

interface ImageInfo { title: string; imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: unknown }> }[] }

export function photoFrom(page: ImageInfo): { photoUrl: string; photoCredit: string; photoLicence: string; photoPage: string } | null {
  const info = page.imageinfo?.[0];
  const text = (k: string) => plain(String(info?.extmetadata?.[k]?.value ?? ""));
  const licence = text("LicenseShortName");
  const url = info?.thumburl ?? info?.url;
  if (!info?.descriptionurl || !/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(url ?? "") || !freeLicence(licence)) return null;
  return { photoUrl: url!, photoCredit: (text("Artist") || text("Credit") || "Unknown author").slice(0, 160), photoLicence: licence.slice(0, 60), photoPage: info.descriptionurl };
}

const isAdult = (birthDate: string, now = new Date()) => new Date(`${Number(birthDate.slice(0, 4)) + ADULT}${birthDate.slice(4)}T00:00:00Z`) <= now;

export function matchPhotos<T extends PersonRecord & { id: number }>(rows: Row[], players: T[], now = new Date()): Map<number, string> {
  const byDay = Map.groupBy(players.filter((p) => p.birthDate), (p) => `${p.birthDate}:${p.gender}`);
  const out = new Map<number, string>();
  for (const r of rows) {
    if (!isAdult(r.birthDate, now)) continue;
    const found = resolvePerson({ names: [r.name], birthDate: r.birthDate, gender: r.gender, nationality: null }, byDay.get(`${r.birthDate}:${r.gender}`) ?? []);
    if (found.kind === "match" && !out.has(found.target.id)) out.set(found.target.id, r.file);
  }
  return out;
}

export async function ingestPhotos(fetcher: typeof fetchWithRetry = fetchWithRetry): Promise<{ players: number; matched: number; photos: number }> {
  const store = new IngestStore("wikimedia");
  await IngestStore.registerProviders();
  return store.run("photos", async () => {
    const players = (await db.player.findMany({ where: { isDemo: false, birthDate: { not: null }, photoUrl: null }, select: { id: true, fullName: true, shortName: true, birthDate: true, gender: true, nationality: true } }))
      .map((p) => ({ id: p.id, names: [...new Set([p.fullName, p.shortName])], birthDate: p.birthDate!.toISOString().slice(0, 10), gender: p.gender, nationality: p.nationality }));
    if (!players.length) return { players: 0, matched: 0, photos: 0 };
    const years = players.map((p) => Number(p.birthDate.slice(0, 4)));
    const last = new Date().getUTCFullYear() - ADULT;
    const first = years.reduce((a, b) => Math.min(a, b), 9999);
    const ranges: [number, number][] = [];
    // Newest first, so today's players have photos within the first minutes. Few players have photos before 1970.
    for (let y = last + 1; y > first; ) {
      const size = y > 1970 ? 1 : 10;
      ranges.push([y - size, y]);
      y -= size;
    }
    let matched = 0;
    let photos = 0;
    let failures = 0;
    for (const [from, to] of ranges) {
      let rows: Row[];
      try {
        const res = await fetcher(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql(from, to))}`, { headers: { ...headers, accept: "application/sparql-results+json" } });
        if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
        rows = parseRows(await res.json());
        failures = 0;
      } catch (err) {
        // One slow year is normal. Three in a row means Wikidata is down or unreachable.
        if (++failures >= 3) throw err;
        logger.warn({ err: (err as Error).message, from, to }, "photo years skipped, a later run will fill them");
        continue;
      }
      const found = matchPhotos(rows, players);
      matched += found.size;
      const files = [...new Set(found.values())];
      const info = new Map<string, NonNullable<ReturnType<typeof photoFrom>>>();
      for (let i = 0; i < files.length; i += 50) {
        const body = new URLSearchParams({ action: "query", format: "json", formatversion: "2", prop: "imageinfo", iiprop: "url|extmetadata", iiextmetadatafilter: "Artist|Credit|LicenseShortName", iiurlwidth: String(WIDTH), titles: files.slice(i, i + 50).map((f) => `File:${f}`).join("|") });
        const res = await fetcher("https://commons.wikimedia.org/w/api.php", { method: "POST", headers: { ...headers, "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
        if (!res.ok) throw new Error(`Wikimedia Commons answered ${res.status}`);
        const data = (await res.json()) as { query?: { normalized?: { from: string; to: string }[]; pages?: ImageInfo[] } };
        const original = new Map(data.query?.normalized?.map((n) => [n.to, n.from]));
        for (const p of data.query?.pages ?? []) {
          const photo = photoFrom(p);
          if (photo) for (const t of [p.title, original.get(p.title)]) if (t) info.set(t.replace(/^File:/, ""), photo);
        }
        await pause(400);
      }
      const updates = [...found].flatMap(([id, file]) => (info.has(file) ? [{ id, ...info.get(file)! }] : []));
      if (updates.length) {
        await db.$executeRaw`
          UPDATE "Player" p SET "photoUrl" = x."photoUrl", "photoCredit" = x."photoCredit", "photoLicence" = x."photoLicence", "photoPage" = x."photoPage"
          FROM jsonb_to_recordset(${JSON.stringify(updates)}::jsonb) AS x(id int, "photoUrl" text, "photoCredit" text, "photoLicence" text, "photoPage" text) WHERE p.id = x.id`;
      }
      photos += updates.length;
      logger.info({ born: to - from === 1 ? from : `${from}-${to - 1}`, found: rows.length, matched: found.size, photos: updates.length }, "photos added");
      await pause(1_000);
    }
    return { players: players.length, matched, photos };
  });
}

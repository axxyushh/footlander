import { attr, findAll, grid, parseHtml, text, type Node } from "./html";

/** A trophy and the Wikipedia page that lists who won it and when. */
export interface Trophy { page: string; title: string; /** Country code of a national trophy, or null for an international one. */ country: string | null; kind: "LEAGUE" | "CUP" | "INTERNATIONAL" }

const country = (code: string, adjective: string, league: string, cups: [string, string][] = []): Trophy[] => [
  { page: league, title: `${adjective} champions`, country: code, kind: "LEAGUE" },
  ...cups.map(([page, title]) => ({ page, title, country: code, kind: "CUP" as const })),
];
const list = (adjective: string) => `List of ${adjective} football champions`;
const abroad = (page: string, title: string): Trophy => ({ page, title, country: null, kind: "INTERNATIONAL" });

/** In the order they are shown. */
export const TROPHIES: Trophy[] = [
  abroad("List of European Cup and UEFA Champions League finals", "European Cup and Champions League"),
  abroad("List of UEFA Cup and Europa League finals", "UEFA Cup and Europa League"),
  abroad("List of UEFA Cup Winners' Cup finals", "Cup Winners' Cup"),
  abroad("UEFA Conference League", "Conference League"),
  abroad("UEFA Super Cup", "UEFA Super Cup"),
  abroad("FIFA Club World Cup", "Club World Cup"),
  abroad("List of Intercontinental Cup matches", "Intercontinental Cup"),
  abroad("Inter-Cities Fairs Cup", "Inter-Cities Fairs Cup"),
  ...country("gb-eng", "English", list("English"), [["List of FA Cup finals", "FA Cup"], ["List of EFL Cup finals", "League Cup"], ["FA Community Shield", "Community Shield"]]),
  ...country("es", "Spanish", list("Spanish"), [["List of Copa del Rey finals", "Copa del Rey"], ["Supercopa de España", "Supercopa de España"]]),
  ...country("de", "German", list("German"), [["DFB-Pokal", "DFB-Pokal"], ["Franz Beckenbauer Supercup", "German Supercup"]]),
  ...country("it", "Italian", list("Italian"), [["Coppa Italia", "Coppa Italia"], ["Supercoppa Italiana", "Supercoppa Italiana"]]),
  ...country("fr", "French", list("French"), [["Coupe de France", "Coupe de France"], ["Coupe de la Ligue", "Coupe de la Ligue"], ["Trophée des Champions", "Trophée des Champions"]]),
  ...country("pt", "Portuguese", list("Portuguese"), [["Taça de Portugal", "Taça de Portugal"], ["Taça da Liga", "Taça da Liga"], ["Supertaça Cândido de Oliveira", "Supertaça"]]),
  ...country("nl", "Dutch", list("Dutch"), [["KNVB Cup", "KNVB Cup"], ["Johan Cruyff Shield", "Johan Cruyff Shield"]]),
  ...country("gb-sct", "Scottish", list("Scottish"), [["List of Scottish Cup finals", "Scottish Cup"], ["Scottish League Cup", "Scottish League Cup"]]),
  ...country("tr", "Turkish", list("Turkish"), [["Turkish Cup", "Turkish Cup"]]),
  ...country("gr", "Greek", list("Greek"), [["Greek Football Cup", "Greek Cup"]]),
  ...country("at", "Austrian", list("Austrian"), [["Austrian Cup", "Austrian Cup"]]),
  ...country("ua", "Ukrainian", list("Ukrainian"), [["Ukrainian Cup", "Ukrainian Cup"]]),
  ...country("pl", "Polish", list("Polish")),
  ...country("be", "Belgian", list("Belgian")),
  ...country("no", "Norwegian", list("Norwegian")),
  ...country("cz", "Czech", list("Czech")),
  ...country("ch", "Swiss", list("Swiss")),
  ...country("dk", "Danish", list("Danish")),
  ...country("se", "Swedish", list("Swedish")),
  ...country("rs", "Serbian", list("Serbian")),
  ...country("hu", "Hungarian", list("Hungarian")),
  ...country("ro", "Romanian", list("Romanian")),
  ...country("bg", "Bulgarian", list("Bulgarian")),
  ...country("il", "Israeli", list("Israeli")),
  ...country("si", "Slovenian", list("Slovenian")),
  ...country("fi", "Finnish", list("Finnish")),
];

/** What the titles of a club from this country cover. */
export function coverage(code: string | null): { league: boolean; cups: boolean } {
  return { league: TROPHIES.some((t) => t.country === code && t.kind === "LEAGUE"), cups: TROPHIES.some((t) => t.country === code && t.kind === "CUP") };
}
export const trophyOrder = (title: string) => {
  const i = TROPHIES.findIndex((t) => t.title === title);
  return i < 0 ? TROPHIES.length : i;
};

export interface Winner { /** Linked article title. */ page: string; name: string; years: { year: number; label: string | null }[] }
export interface Winners { winners: Winner[]; /** Rows whose years do not add up to the count beside them. */ rejected: string[] }

const SEASON = /\b(1[89]\d\d|20\d\d)(?:\s*[–\-/]\s*(\d{4}|\d{2})(?!\d))?/g;

/** "2003–04" counts for 2004, the year the season ended. */
export function years(s: string): Winner["years"] {
  return [...s.matchAll(SEASON)].map((m) => {
    const from = Number(m[1]);
    if (!m[2]) return { year: from, label: null };
    return { year: m[2].length === 4 ? Number(m[2]) : Math.floor((from + 1) / 100) * 100 + (from % 100 === 99 ? 0 : Number(m[2])), label: `${from}–${from % 100 === 99 ? from + 1 : m[2].slice(-2)}` };
  });
}

const link = (cell: Node): string | null => {
  for (const a of findAll(cell, (n) => n.tag === "a")) {
    const href = /^(?:https:\/\/en\.wikipedia\.org)?\/wiki\/([^#?]+)/.exec(attr(a, "href") ?? "")?.[1];
    if (href && !/^(File|Help|Category|Wikipedia):/i.test(href) && text(a)) return decodeURIComponent(href).replace(/_/g, " ");
  }
  return null;
};
const flat = (cell: Node) => text(cell).replace(/\n/g, " ");

const CLUB = /^(club|team)/i;
const COUNT = /^(winners?|wins|titles?|title\(s\)|won|champions|championships)\b/i;
const YEARS = /^(years? won|winning (years|seasons)|seasons won|season\(s\)|years$|years \(\*|champion(ship)? (years|seasons))/i;

/** Most pages have a table of clubs with the number of wins and the winning years. */
function fromClubTable(tables: Node[][][]): Winners | null {
  let best: Winners | null = null;
  for (const rows of tables) {
    const head = (rows[0] ?? []).map(flat);
    const club = head.findIndex((h) => CLUB.test(h));
    const won = head.findIndex((h) => COUNT.test(h));
    const when = head.findIndex((h, i) => i !== won && YEARS.test(h));
    if (club < 0 || won < 0 || when < 0) continue;
    const out: Winners = { winners: [], rejected: [] };
    for (const r of rows.slice(1)) {
      if (!r[club] || !r[won] || !r[when]) continue;
      const count = Number(/^\d+/.exec(flat(r[won]))?.[0] ?? 0);
      const name = flat(r[club]);
      if (!count || /^total/i.test(name)) continue;
      const list = years(flat(r[when]));
      const page = link(r[club]);
      if (page && list.length === count) out.winners.push({ page, name, years: list });
      else out.rejected.push(`${name}: ${count} wins, ${list.length} years`);
    }
    if (!best || out.winners.length > best.winners.length) best = out;
  }
  return best;
}

interface Entry { page: string; name: string; at: Winner["years"][number] }

/** Every winner in a table of seasons or finals. A shared title names both clubs in one cell. */
function seasonEntries(rows: Node[][]): Entry[] {
  const head = (rows[0] ?? []).map(flat);
  const when = head.findIndex((h) => /^(season|year|final$)/i.test(h));
  const winner = head.findIndex((h) => /^(winners?|champions?)\b/i.test(h));
  if (when < 0 || winner < 0) return [];
  return rows.slice(1).flatMap((r) => {
    const at = r[when] && years(flat(r[when]))[0];
    if (!at || !r[winner]) return [];
    return findAll(r[winner], (n) => n.tag === "a").flatMap((a) => {
      const page = link({ tag: "td", attrs: "", kids: [a] });
      return page ? [{ page, name: text(a), at }] : [];
    });
  });
}

/** Others list every final or season. The count is checked against the page's own totals. */
function fromSeasonTable(tables: Node[][][], real: (page: string) => string): Winners | null {
  const totals = new Map<string, number>();
  for (const rows of tables) {
    const head = (rows[0] ?? []).map(flat);
    const club = head.findIndex((h) => CLUB.test(h));
    const won = head.findIndex((h) => COUNT.test(h));
    if (club < 0 || won < 0 || totals.size) continue;
    for (const r of rows.slice(1)) {
      const page = r[club] && link(r[club]);
      const count = /^\d+/.exec(r[won] ? flat(r[won]) : "")?.[0];
      if (page && count) totals.set(real(page), Number(count));
    }
  }
  const lists = tables.map(seasonEntries).filter((l) => l.length);
  if (!lists.length || !totals.size) return null;
  // One long list, or one list per era.
  const results = [...lists, lists.flat()].map((list) => {
    const out: Winners = { winners: [], rejected: [] };
    for (const [page, rows] of Map.groupBy(list, (e) => real(e.page))) {
      // A replay repeats the season on a second row.
      const won = [...new Map(rows.map((e) => [e.at.label ?? e.at.year, e.at])).values()];
      if (totals.get(page) === won.length) out.winners.push({ page, name: rows[0]!.name, years: won });
      else out.rejected.push(`${rows[0]!.name}: ${totals.get(page) ?? "no"} wins, ${won.length} years`);
    }
    return out;
  });
  const size = (w: Winners) => w.winners.reduce((n, x) => n + x.years.length, 0);
  return results.reduce((a, b) => (size(b) > size(a) ? b : a));
}

const readTables = (html: string) => findAll(parseHtml(html), (n) => n.tag === "table" && /\bwikitable\b/.test(attr(n, "class") ?? "")).map(grid);

/** Articles named as winners on the page, which may be a club's former names. */
export const winnerPages = (html: string): string[] => [...new Set(readTables(html).flatMap(seasonEntries).map((e) => e.page))];

/** `real` gives the present article for a former name, so a renamed club's wins are counted together. */
export function winnersFrom(html: string, real: (page: string) => string = (p) => p): Winners {
  const tables = readTables(html);
  const a = fromClubTable(tables);
  if (a?.winners.length) return a;
  return fromSeasonTable(tables, real) ?? a ?? { winners: [], rejected: [] };
}

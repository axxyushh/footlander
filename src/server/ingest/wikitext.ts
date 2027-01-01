/** Reads a footballer's facts from the source text of an English Wikipedia article. */

export interface Spell { club: string; page: string | null; years: string; apps: number | null; goals: number | null; loan: boolean }
export interface Career {
  birthDate: string | null;
  club: { name: string; page: string | null } | null;
  spells: Spell[];
  /** Every club competition. Null unless the article's columns add up. */
  clubTotal: { apps: number; goals: number } | null;
  national: { apps: number; goals: number } | null;
  asOf: string | null;
}

/** The template that starts at `from`, with its nested templates. */
function template(w: string, from: number): string {
  let depth = 0;
  for (let i = from; i < w.length; i++) {
    if (w.startsWith("{{", i)) {
      depth++;
      i++;
    } else if (w.startsWith("}}", i)) {
      i++;
      if (--depth === 0) return w.slice(from + 2, i - 1);
    }
  }
  return "";
}

const strip = (s: string) => s.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref\b[^>]*\/>/gi, "").replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "");

/** Splits on | outside nested templates and links. */
function fields(t: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < t.length; i++) {
    const two = t.slice(i, i + 2);
    if (two === "{{" || two === "[[") {
      depth++;
      i++;
    } else if (two === "}}" || two === "]]") {
      depth--;
      i++;
    } else if (t[i] === "|" && depth === 0) {
      out.push(t.slice(start, i));
      start = i + 1;
    }
  }
  out.push(t.slice(start));
  return out;
}

/** Wiki markup as plain text. */
export function plainText(v: string): string {
  let s = strip(v);
  for (let i = 0; i < 5 && s.includes("{{"); i++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, t: string) => (/^\s*(nowrap|nobr|small)\s*\|/i.test(t) ? t.slice(t.indexOf("|") + 1) : ""));
  return s.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, "$1").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/'{2,}/g, "").replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/\s+/g, " ").trim();
}
const number = (v: string | undefined): number | null => {
  const m = /^\d[\d,]*/.exec(plainText(v ?? ""));
  return m ? Number(m[0].replace(/,/g, "")) : null;
};
const linked = (v: string): string | null => /\[\[:?(?:en:)?([^\]|#]+)/.exec(strip(v))?.[1]?.replace(/_/g, " ").trim() ?? null;

/** Junior, Olympic and regional sides are not the senior national team. */
const SENIOR = (name: string) => !/\bU-?\d\d\b|under-?\s?\d\d|olympic|youth|\bB\b|futsal|beach|amateur|league xi|catalonia|basque|andalusia|galicia\b|brittany|corsica|occitania|canary|valencian|navarre|murcia|aragon/i.test(name);

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export function dayIn(s: string): string | null {
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(s) ?? (/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(s)?.map((x, i, a) => (i === 1 ? a[2]! : i === 2 ? a[1]! : x)) ?? null);
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  return m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : null;
}

/** Second teams, whose matches the facts box counts and the table often leaves out. */
const RESERVES = (name: string) => /\b(B|C|II|III|Castilla|Atl[eè]tic|Mirandilla|Reserves?|Primavera|Jong .*)$/.test(name) || /^Jong /.test(name);

/**
 * The "Career total" row lists appearances and goals for each kind of competition, then in all. It counts
 * only when the parts add up to the whole, give or take the slip or two that long tables collect, and
 * when its league part covers the clubs in the facts box. A table that leaves early clubs out is no career.
 */
export function careerTotal(w: string, league: { all: number; senior: number }): { apps: number; goals: number } | null {
  const text = strip(w);
  const rows = [...text.matchAll(/^[!|][^\n]*career totals?'*((?:[^\n]*)(?:\n[!|](?![-}])[^\n]*)*)/gim)];
  // One-club players often have a plain "Total" row. Elsewhere that label means one club's total, so it has to cover everything.
  const plain = rows.length === 0;
  for (const m of plain ? text.matchAll(/^[!|][^\n]*\btotal'*((?:[^\n]*)(?:\n[!|](?![-}])[^\n]*)*)/gim) : rows) {
    const cells = m[1]!.split(/!!|\|\||\n[!|]/).map((c) => plainText(c.replace(/^[^|[{]*=[^|]*\|/, ""))).filter(Boolean);
    const values = cells.filter((c) => !/^[—–-]$/.test(c));
    if (values.length < 4 || values.length % 2 || !values.every((c) => /^\d[\d,]*$/.test(c))) continue;
    const n = values.map((c) => Number(c.replace(/,/g, "")));
    const [apps, goals] = [n.at(-2)!, n.at(-1)!];
    const sum = (odd: number) => n.slice(0, -2).reduce((t, v, i) => (i % 2 === odd ? t + v : t), 0);
    const slip = Math.max(2, apps * 0.01);
    if (Math.abs(sum(0) - apps) > slip || Math.abs(sum(1) - goals) > slip) continue;
    // Brazilian league tables split off the state championships, which the facts box includes.
    const least = !plain && /state league|campeonato (paulista|carioca|mineiro|gaúcho)|regional league/i.test(w) ? 0.8 : plain ? 0.98 : 0.93;
    if (n[0]! < league.senior * least - 5 || n[0]! > league.all * 1.25 + 5 || apps < league.senior - 5) continue;
    return { apps, goals };
  }
  return null;
}

export function readCareer(w: string): Career | null {
  const at = w.search(/\{\{\s*Infobox (football|soccer) biography/i);
  if (at < 0) return null;
  const box = new Map<string, string>();
  for (const f of fields(strip(template(w, at))).slice(1)) {
    const eq = f.indexOf("=");
    if (eq > 0) box.set(f.slice(0, eq).trim().toLowerCase().replace(/[_ -]/g, ""), f.slice(eq + 1).trim());
  }
  const born = /\{\{\s*birth[ -]date[^{}]*\}\}/i.exec(box.get("birthdate") ?? "")?.[0] ?? "";
  const ymd = born.slice(2, -2).split("|").map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).slice(0, 3);
  const birthDate = ymd.length === 3 ? `${ymd[0]}-${ymd[1]!.padStart(2, "0")}-${ymd[2]!.padStart(2, "0")}` : null;

  const spells: Spell[] = [];
  const national: { apps: number; goals: number }[] = [];
  for (let i = 1; i <= 40; i++) {
    const club = box.get(`clubs${i}`);
    const name = club ? plainText(club) : "";
    if (club && name) {
      const loan = /→|\(loan\)/i.test(name);
      spells.push({ club: name.replace(/^→\s*|\s*\(loan\)/gi, "").trim(), page: linked(club), years: plainText(box.get(`years${i}`) ?? ""), apps: number(box.get(`caps${i}`)), goals: number(box.get(`goals${i}`)), loan });
    }
    const team = plainText(box.get(`nationalteam${i}`) ?? "");
    const caps = number(box.get(`nationalcaps${i}`));
    if (team && SENIOR(`${team} ${linked(box.get(`nationalteam${i}`)!) ?? ""}`) && caps !== null) national.push({ apps: caps, goals: number(box.get(`nationalgoals${i}`)) ?? 0 });
  }
  const current = box.get("currentclub") ?? "";
  const club = plainText(current);
  const sum = (of: Spell[]) => of.reduce((t, s) => t + (s.apps ?? 0), 0);
  const league = { all: sum(spells), senior: sum(spells.filter((s) => !RESERVES(s.club))) };
  return {
    birthDate,
    club: club && !/\((?!loan|on loan)[^)]*(manager|coach|assistant|director|scout|analyst|academy|owner|president|youth|U\d)/i.test(club) && !/^(retired|free agent|unattached|none)/i.test(club) ? { name: club.replace(/\s*\([^)]*\)$/, ""), page: linked(current) } : null,
    spells,
    clubTotal: careerTotal(w, league),
    national: national.length ? { apps: national.reduce((t, n) => t + n.apps, 0), goals: national.reduce((t, n) => t + n.goals, 0) } : null,
    asOf: dayIn(plainText(box.get("clubupdate") ?? box.get("pcupdate") ?? "")),
  };
}

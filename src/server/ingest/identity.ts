import { fold } from "@/lib/text";

export interface PersonRecord {
  /** Full spellings only. Abbreviations ("J. Murphy") would merge the Murphy twins. */
  names: string[];
  birthDate?: string | null;
  nationality?: string | null;
  gender: "MEN" | "WOMEN";
}

export interface PersonScore {
  score: number;
  reasons: string[];
}

/** At or above this the records are the same person. */
export const MATCH_AT = 0.85;
/** From here up to MATCH_AT a human should look. */
export const REVIEW_AT = 0.6;

function nameSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const x = a.split(" ");
  const y = b.split(" ");
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const longSet = new Set(long);
  const shared = short.filter((t) => longSet.has(t)).length;
  // "Lionel Messi" inside "Lionel Andres Messi Cuccittini". A lone token ("Pedro") proves less.
  if (shared === short.length) return short.length >= 2 ? 0.92 : 0.6;
  // "K De Bruyne" against "Kevin De Bruyne".
  if (short.length === long.length || short.length >= 2) {
    const initialsFit = short.every((t, i) => longSet.has(t) || (t.length === 1 && long[i]?.startsWith(t)));
    if (initialsFit && short.at(-1) === long.at(-1)) return 0.8;
  }
  // "Phil Foden" / "Philip Foden", "Dani Olmo" / "Daniel Olmo".
  if (short.length === long.length && short.at(-1) === long.at(-1)) {
    const prefix = (p: string, q: string) => Math.min(p.length, q.length) >= 3 && (p.startsWith(q.slice(0, 3)) && (p.startsWith(q) || q.startsWith(p) || q.startsWith(p.slice(0, -1)) || p.startsWith(q.slice(0, -1))));
    if (short.every((t, i) => t === long[i] || prefix(t, long[i]!))) return 0.86;
  }
  if (shared >= 2) return 0.7;
  if (shared === 1 && short.at(-1) === long.at(-1)) return 0.5;
  return shared > 0 ? 0.35 : 0;
}

/**
 * Deterministic score from 0 to 1. A date of birth is the strongest signal: equal dates let a
 * partial name through, different dates rule the pair out whatever the names say.
 */
export function scorePerson(a: PersonRecord, b: PersonRecord): PersonScore {
  if (a.gender !== b.gender) return { score: 0, reasons: ["different gender"] };
  let name = 0;
  for (const x of a.names) for (const y of b.names) name = Math.max(name, nameSimilarity(fold(x), fold(y)));
  const reasons = [`name ${name.toFixed(2)}`];
  const sameCountry =
    a.nationality && b.nationality ? teamKey(a.nationality) === teamKey(b.nationality) : null;
  if (a.birthDate && b.birthDate) {
    if (a.birthDate !== b.birthDate) return { score: 0, reasons: [...reasons, "different birth date"] };
    reasons.push("same birth date");
    // Same birthday and surname but a different first name describes twins (Lars and Sven Bender),
    // so that alone is never enough to merge.
    const score = name >= 0.7 ? 0.98 : name >= 0.5 ? (sameCountry === false ? 0.4 : 0.7) : 0.2;
    return { score, reasons };
  }
  if (sameCountry === false) return { score: Math.min(0.5, name * 0.5), reasons: [...reasons, "different nationality"] };
  if (sameCountry) {
    reasons.push("same nationality");
    return { score: name >= 0.92 ? 0.93 : name >= 0.86 ? 0.87 : name >= 0.8 ? 0.72 : name * 0.7, reasons };
  }
  reasons.push("nationality unknown");
  return { score: name === 1 ? 0.7 : name >= 0.8 ? 0.62 : name * 0.6, reasons };
}

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/**
 * Loose spelling check, only used when two providers already agree that this player wore the
 * same shirt for the same team in the same match: "Vitalii Mykolenko" / "Vitaliy Mykolenko".
 */
export function plausibleSpelling(a: string[], b: string[]): boolean {
  const tokens = (names: string[]) => names.flatMap((n) => fold(n).split(" ")).filter((t) => t.length >= 3);
  const right = tokens(b);
  return tokens(a).some((x) => right.some((y) => x === y || editDistance(x, y) <= Math.floor(Math.max(x.length, y.length) / 3)));
}

export type Resolution<T> =
  | { kind: "match"; target: T; score: number; reasons: string[] }
  | { kind: "review"; target: T; score: number; reasons: string[] }
  | { kind: "new" };

/** Picks the best candidate. Two near-equal strong candidates are ambiguous, so neither is merged. */
export function resolvePerson<T extends PersonRecord>(record: PersonRecord, candidates: T[]): Resolution<T> {
  const ranked = candidates
    .map((target) => ({ target, ...scorePerson(record, target) }))
    .filter((c) => c.score >= REVIEW_AT)
    .sort((a, b) => b.score - a.score);
  const [best, second] = ranked;
  if (!best) return { kind: "new" };
  const ambiguous = second !== undefined && best.score - second.score < 0.04;
  if (best.score >= MATCH_AT && !ambiguous) return { kind: "match", ...best };
  return { kind: "review", ...best, reasons: ambiguous ? [...best.reasons, "more than one candidate"] : best.reasons };
}

/** Legal forms and filler words that carry no identity. "Real", "Atlético" and "Sporting" do, so they stay. */
const CLUB_NOISE = new Set(
  "fc cf afc sc ac as ss ssc us rc rcd cd ud sd ca cfc bc bv sbv sv vfl vfb tsg fsv spvgg sbv bsc osc ogc losc stade club de do da del di der the futbol football calcio balompie sad".split(" "),
);

/** City names shared by several clubs, which a one-word match must not decide. */
const SHARED_CITIES = new Set("paris madrid milan roma london manchester sevilla lisboa rotterdam hamburg berlin porto istanbul moscow athens".split(" "));

const TEAM_ALIASES: Record<string, string> = {
  "bayern munchen": "bayern munich",
  "fc bayern munchen": "bayern munich",
  "fc internazionale milano": "internazionale",
  inter: "internazionale",
  "inter milan": "internazionale",
  psv: "psv eindhoven",
  "rcd espanyol de barcelona": "espanyol",
  "sporting clube de portugal": "sporting cp",
  "sport lisboa e benfica": "benfica",
  "club atletico de madrid": "atletico madrid",
  "paris saint germain fc": "paris saint germain",
  psg: "paris saint germain",
  usa: "united states",
  "united states of america": "united states",
  "west germany": "germany",
  "east germany": "german dr",
  zaire: "congo dr",
  "serbia montenegro": "serbia and montenegro",
  "south korea": "korea republic",
  korea: "korea republic",
  "ivory coast": "cote d ivoire",
  "cote divoire": "cote d ivoire",
  "czech republic": "czechia",
  turkey: "turkiye",
  "cape verde islands": "cape verde",
  "cabo verde": "cape verde",
  "dr congo": "congo dr",
  "democratic republic of the congo": "congo dr",
  "congo democratic republic": "congo dr",
  "ir iran": "iran",
  china: "china pr",
  "bosnia herzegovina": "bosnia and herzegovina",
  "republic of ireland": "ireland",
};

export function teamKey(name: string): string {
  const folded = fold(name).replace(/\bwomens?\b|\bwfc\b|\blfc\b(?=.)/g, "").trim();
  return TEAM_ALIASES[folded] ?? folded;
}

function coreTokens(key: string): string[] {
  const tokens = key.split(" ").filter((t) => !CLUB_NOISE.has(t) && !/^\d{2,4}$/.test(t));
  return tokens.length ? tokens : key.split(" ");
}

export type TeamNameMatch = "exact" | "core" | "contained" | null;

/**
 * exact      same name after folding and aliases
 * core       same once legal forms are removed: "Arsenal FC" and "Arsenal"
 * contained  one name's distinctive words sit inside the other: "Rennais" in "Stade Rennais FC 1901"
 */
export function compareTeamNames(a: string, b: string): TeamNameMatch {
  const x = teamKey(a);
  const y = teamKey(b);
  if (x === y) return "exact";
  const p = coreTokens(x);
  const q = coreTokens(y);
  if (p.join(" ") === q.join(" ")) return "core";
  const [s, l] = p.length <= q.length ? [p, q] : [q, p];
  if (s.length === 1 && (s[0]!.length < 4 || SHARED_CITIES.has(s[0]!))) return null;
  const long = new Set(l);
  return s.every((t) => long.has(t)) ? "contained" : null;
}
